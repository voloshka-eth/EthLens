import {Injectable, NotFoundException, BadGatewayException} from '@nestjs/common';
import {formatEther, TransactionNotFoundError, TransactionReceipt,
    erc20Abi, parseEventLogs, formatUnits,
    numberToBytes
} from "viem";
import type {Hash } from "viem";
import {BlockchainService} from "../blockchain/blockchain.service"
import {TransactionDTO} from "./dto/transaction.dto"
import {ReceiptDTO} from "./dto/receipt.dto";
import {Erc20TransferDTO} from "./dto/erc20-transfer.dto"
import { log } from 'node:console';

@Injectable()
export class TransactionService {
    constructor(private readonly blockchainService : BlockchainService){}

    async getTransaction(hash : Hash):Promise<TransactionDTO>{
        const tx = await this.blockchainService.getTransactionByHash(hash).catch((error : unknown) => {
            //1** info
            //2** success
            //3** redirect
            //4** client error
            //5** server error
            if (error instanceof TransactionNotFoundError){
                throw new NotFoundException("Transaction was not found");
            };

            throw new BadGatewayException("Ethereum RPC request failed");
        });

        const receipt = tx.blockNumber === null ? null : await this.blockchainService.getTransactionReceipt(hash).catch(() => {
            throw new BadGatewayException("Transaction receipt unavailable");
        });

        if(receipt && receipt.blockHash !== tx.blockHash){
            throw new BadGatewayException("Transaction block changed, please retry")
        }

        const tokenTransfers = receipt ? await this.decodeErc20Transfers(receipt) : null;
         
        return { 
            chainID : 1,
            hash : hash,
            from : tx.from,
            to : tx.to ?? null,
            valueWei : tx.value.toString(),
            valueEth : formatEther(tx.value).toString(),
            blockNumber : tx.blockNumber?.toString() ?? null,
            gasLimit : tx.gas.toString(),
            gasPriceWei : tx.gasPrice?.toString() ?? null,
            nonce : tx.nonce,
            input : tx.input,
            type : tx.type,
            receipt : receipt ? this.mapReceipt(receipt) : null,
            tokenTransfers : tokenTransfers
                }
        }


        private mapReceipt(receipt : TransactionReceipt) : ReceiptDTO { 
            const executionFee = receipt.gasUsed * receipt.effectiveGasPrice;
            const blobFee = receipt.blobGasUsed != null && receipt.blobGasPrice != null ? receipt.blobGasPrice * receipt.blobGasUsed : receipt.type === 'eip4844' ? null : 0n;
            const totalFee = blobFee === null ? null : executionFee + blobFee;
            
            return {
                status : receipt.status,
                blockHash : receipt.blockHash,
                transactionIndex : receipt.transactionIndex,
                gasUsed : receipt.gasUsed.toString(),
                effectiveGasPriceWei : receipt.effectiveGasPrice.toString(),
                executionFeeWei : executionFee.toString(),
                blobFeeWei : blobFee?.toString() ?? null,
                feeWei : totalFee?.toString() ?? null,
                feeEth : totalFee === null ? null: formatEther(totalFee),
                contractAddress : receipt.contractAddress ?? null,
                logsCount : receipt.logs.length
            }
        }

        private async decodeErc20Transfers(receipt : TransactionReceipt): Promise<Erc20TransferDTO[]>{
            const logs = parseEventLogs({
                abi : erc20Abi,
                eventName : 'Transfer',
                logs : receipt.logs.filter(log => log.topics.length === 3 && log.data.length === 66),
                strict : true
            });

            const transfers : Erc20TransferDTO[] = [];
            const metaDataCache = new Map<string, {symbol : string | null; decimals : number | null}>();
            for(const log of logs){
                const tokenAddress = log.address;
                const key = tokenAddress.toLowerCase();
                let metadata = metaDataCache.get(key);
                
                if(!metadata){
                    metadata = await this.blockchainService.getTokenMetadata(tokenAddress, receipt.blockNumber);
                    metaDataCache.set(key, metadata)
                }
                const {from, to, value} = log.args;
            transfers.push({
                tokenAddress,
                symbol : metadata.symbol,
                decimals : metadata.decimals,
                from,
                to,
                amountRaw : value.toString(),

                amount : metadata.decimals === null ? null :formatUnits(value, metadata.decimals),
                logIndex : log.logIndex,
                });
            }

            return transfers;
        }
    }
    
