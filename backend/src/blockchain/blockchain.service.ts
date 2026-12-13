import {Injectable, ServiceUnavailableException} from "@nestjs/common";
import {ConfigService} from "@nestjs/config";
import {createPublicClient, http, erc20Abi, rpcSchema} from "viem";
import {mainnet} from "viem/chains";
import type {Hash, Address} from "viem";
import type {AlchemyRpcSchema, AlchemyTransferParams} from "./types/alchemy.types"

@Injectable()
export class BlockchainService{
    private readonly client;
    constructor(config:ConfigService){
        this.client = createPublicClient({chain: mainnet,rpcSchema : rpcSchema<AlchemyRpcSchema>() ,transport: http(config.getOrThrow<string>("ETH_RPC_URL"))});
    }

    async getLatestBlock(){
        const chainId = await this.client.getChainId();
        if(chainId !== mainnet.id) throw new ServiceUnavailableException("RPC must point to Ethereum Mainnet");
        const blockNumber = await this.client.getBlockNumber();

        return {
            chain : "Ethereum",
            chainId,
            blockNumber : blockNumber.toString(),
        };
    }
    
    async getAssetTransfers(params : AlchemyTransferParams){
        return await this.client.request({
            method : "alchemy_getAssetTransfers",
            params : [params],
    });
    }

    async getTransactionByHash(hash : Hash){
        return await this.client.getTransaction({hash : hash});
    }

    async getTransactionReceipt(hash : Hash){
        return await this.client.getTransactionReceipt({hash : hash});
    }

    async getBalance(address : Address){
        return await this.client.getBalance({address});
    } //eth_getBalance

    async getTokenMetadata(tokenAddress : Address, blockNumber : bigint){
        const [symbol, decimals] = await Promise.all([
            this.client.readContract({
                address : tokenAddress,
                abi : erc20Abi,
                functionName : 'symbol',
                blockNumber,
                }).catch(() => null),

            this.client.readContract({
                address : tokenAddress,
                abi : erc20Abi,
                functionName : 'decimals',
                blockNumber
            }).catch(() => null)
        ])
        
        return {symbol, decimals};
    }
}