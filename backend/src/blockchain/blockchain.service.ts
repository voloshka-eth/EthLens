import {Injectable, ServiceUnavailableException, Logger, BadGatewayException} from "@nestjs/common";
import {ConfigService} from "@nestjs/config";
import {createPublicClient, http, erc20Abi, rpcSchema, TransactionNotFoundError, TransactionReceiptNotFoundError} from "viem";
import {mainnet} from "viem/chains";
import type {Hash, Address} from "viem";
import type {AlchemyRpcSchema, AlchemyTransferParams, AlchemyTransferResponse} from "./types/alchemy.types";
import { TtlCache } from '../common/cache/ttl-cache';

@Injectable()
export class BlockchainService{
    private readonly client;
    private readonly logger = new Logger(BlockchainService.name);
    private readonly chainCache = new TtlCache<number>(30000, 1);
    constructor(config:ConfigService){
        this.client = createPublicClient({chain: mainnet,rpcSchema : rpcSchema<AlchemyRpcSchema>() ,transport: http(config.getOrThrow<string>("ETH_RPC_URL"))});
    }

    private readonly transfersCache =
    new TtlCache<AlchemyTransferResponse>(30000, 500);

        private async ensureMainnet(): Promise<number> {
            return this.chainCache.getOrLoad('chain-id', async () => {
            const chainId = await this.safeRpc('eth_chainId', () => this.client.getChainId());

            if (chainId !== mainnet.id) {this.logger.warn('RPC chain ID mismatch'); 
            throw new ServiceUnavailableException('RPC must point to Ethereum Mainnet');}
            
            return chainId;});}

            //no more rpc url leakage in logs
        private async safeRpc<T>(method: string, loader: () => Promise<T>): Promise<T> {
            try {return await loader();} catch (error: unknown) {
            if (error instanceof TransactionNotFoundError || error instanceof TransactionReceiptNotFoundError){throw error;}
            this.logger.warn(`RPC request failed: ${method}`);
            throw new BadGatewayException('Blockchain provider request failed');}}

    async getLatestBlock(){
        const chainId = await this.ensureMainnet();
        const blockNumber = await this.safeRpc("eth_blockNumber", () => this.client.getBlockNumber());

        return {
            chain : "Ethereum",
            chainId,
            blockNumber : blockNumber.toString(),
        };
    }
    
   async getAssetTransfers(params: AlchemyTransferParams): Promise<AlchemyTransferResponse> {
    await this.ensureMainnet();
    const loader = () => this.safeRpc('alchemy_getAssetTransfers', () => this.client.request({method: 'alchemy_getAssetTransfers', params: [params],}));

    if (params.pageKey){return loader();}

    const key = JSON.stringify(Object.entries(params).sort(([a], [b]) => a.localeCompare(b)));

    return this.transfersCache.getOrLoad(key,loader);
}

    async getTransactionByHash(hash : Hash){
    await this.ensureMainnet();
    return this.safeRpc('eth_getTransactionByHash',() => this.client.getTransaction({hash}));
    }

    async getTransactionReceipt(hash : Hash){
        await this.ensureMainnet();
        return this.safeRpc('eth_getTransactionReceipt',() => this.client.getTransactionReceipt({hash}));
    }

    async getBalance(address : Address){
        await this.ensureMainnet();
        return this.safeRpc('eth_getBalance',() => this.client.getBalance({address}));    
    } 

    async getTokenMetadata(tokenAddress : Address, blockNumber : bigint){
        await this.ensureMainnet();
        const [symbol, decimals] = await Promise.all([
            this.safeRpc('eth_call', () => this.client.readContract({
                address : tokenAddress,
                abi : erc20Abi,
                functionName : 'symbol',
                blockNumber,
                })).catch(() => null),

            this.safeRpc('eth_call', () => this.client.readContract({
                address : tokenAddress,
                abi : erc20Abi,
                functionName : 'decimals',
                blockNumber
            })).catch(() => null)
        ])
        
        return {symbol, decimals};
    }
}