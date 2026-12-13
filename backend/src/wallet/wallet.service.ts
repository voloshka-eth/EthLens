import {Injectable, BadGatewayException } from '@nestjs/common';
import {formatEther, formatUnits, numberToHex} from "viem";
import type {Address} from "viem";
import {BlockchainService} from "../blockchain/blockchain.service";
import type {WalletBalanceDTO} from "./dto/wallet-balance.dto";
import type {AlchemyTransfer, AlchemyTransferParams, TransferCategory} from '../blockchain/types/alchemy.types';
import type {WalletTransferDTO} from './dto/wallet-transfer.dto';
import type {WalletTransfersDTO} from './dto/wallet-transfers.dto';
import type {TransferQueryDTO} from './dto/transfer-query.dto';
import { NOTFOUND } from 'node:dns';

@Injectable()
export class WalletService {
    constructor(private readonly blockchainService : BlockchainService){}

    async getBalance(address : Address):Promise<WalletBalanceDTO>{
        const balance = await this.blockchainService.getBalance(address).catch(()=>{
            throw new BadGatewayException("Unable to retrieve wallet balance");
        });

        return {
            chainId : 1,
            address : address,
            balanceWei : balance.toString(),
            balanceEth : formatEther(balance),
        };
    }

    //temp
    async testTransfers(address: Address) {
    return await this.blockchainService
        .getAssetTransfers({
            fromBlock: '0x0',
            toBlock: 'latest',
            fromAddress: address,

            category: [
                'external',
                'internal',
                'erc20',
            ],

            withMetadata: true,
            excludeZeroValue: true,
            order: 'desc',
            maxCount: '0x5',
        });
    }

    private mapTransfer(transfer : AlchemyTransfer, address : Address) : WalletTransferDTO{
        const from = transfer.from.toLowerCase();
        const to = transfer.to?.toLowerCase() ?? null;
        const wallet = address.toLowerCase();

        const direction = from === wallet  && to === wallet ? "self" : from === wallet ? "out" : "in";
        const rawValue = transfer.rawContract.value;
        const rawDecimals = transfer.rawContract.decimal;
        const isNative = transfer.category === "external" || transfer.category === "internal";
        const parsedDecimals = isNative ? 18 : rawDecimals ? Number(rawDecimals) : null;
        const decimals = parsedDecimals !== null && Number.isInteger(parsedDecimals) && parsedDecimals >= 0 && parsedDecimals <= 255 ? parsedDecimals : null; //ai proposition
        const amountRaw = rawValue  == null ? null : BigInt(rawValue).toString();
        const amount = amountRaw !== null && decimals !== null ? formatUnits(BigInt(amountRaw), decimals) : null;
        return { 
            id : transfer.uniqueId,
            hash : transfer.hash,
            blockNumber : BigInt(transfer.blockNum).toString(),
            timestamp : transfer.metadata?.blockTimestamp ?? null,
            from,
            to,
            counterparty : direction === "out" ? to : from,
            direction,
            category : transfer.category,
            tokenAddress : transfer.rawContract.address?.toLowerCase() ?? null,
            symbol : transfer.asset,
            decimals,
            amountRaw,
            amount
        }
    }

    async getTransfer(address : Address, query : TransferQueryDTO):Promise<WalletTransfersDTO>{
        const categories : TransferCategory[] = query.category === "eth" ? ["external", "internal"] : query.category === "erc20"  ? ["erc20"] : ["external", "internal", "erc20"];
        const params : AlchemyTransferParams = {
            fromBlock : "0x0",
            toBlock : 'latest',
            category : categories,
            withMetadata : true,
            excludeZeroValue : true,
            order : "desc",
            maxCount : numberToHex(query.limit),
            ...(query.direction === "out" ? {fromAddress : address} : {toAddress : address}),
            ...(query.pageKey ? {pageKey: query.pageKey} : {}),
            ...(query.tokenAddress ? {contractAddresses : [query.tokenAddress]} : {})
        }

        try {
            const response = await this.blockchainService.getAssetTransfers(params);
            const transfers = response.transfers.map(transfer => this.mapTransfer(transfer, address));
        
        return {
            chainId : 1,
            address : address.toLowerCase(),
            direction : query.direction,
            count : transfers.length,
            transfers,
            nextPageKey : response.pageKey || null,
            hasMore : Boolean(response.pageKey),
            }
        } catch{
            throw new BadGatewayException("Unable to retrieve wallet transfer");
        }

    }
}
