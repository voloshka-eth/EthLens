import { Injectable } from '@nestjs/common';
import type {Address} from "viem";
import {WalletService} from "../wallet/wallet.service";
import type {WalletTransferDTO} from "../wallet/dto/wallet-transfer.dto";
import type {WalletTransfersDTO} from "../wallet/dto/wallet-transfers.dto";
import type {GraphDto, GraphNodeDto, GraphEdgeDto, GraphQueryDto} from "./dto/graph.dto";

@Injectable()
export class GraphService {
    constructor(private readonly walletService : WalletService){}
    async getWalletGraph(address : Address, query : GraphQueryDto):Promise<GraphDto>{
        const options = { 
            category : query.category,
            limit : query.limit,
            pageKey : query.pageKey
        };

        const [incoming, outgoing] = await Promise.all([
            query.direction !== "out" ? this.walletService.getTransfer(address, {...options, direction: "in"}):Promise.resolve(null),
            query.direction !== "in" ? this.walletService.getTransfer(address, {...options, direction: "out"}):Promise.resolve(null),
        ]);

        return this.buildGraph(address, incoming, outgoing);
    }

    private buildGraph(address : Address, incoming : WalletTransfersDTO | null, outgoing : WalletTransfersDTO |null):GraphDto{
        const rootAddress = address.toLowerCase();
        const nodes = new Map<string, GraphNodeDto>();
        const edges = new Map<string, GraphEdgeDto>();
        const uniqueTransfers = new Map<string, WalletTransferDTO>();

        let skippedTransfers = 0;
        nodes.set(rootAddress, {id : rootAddress, address : rootAddress});
        const transfers = [...(incoming?.transfers ?? []), ...(outgoing?.transfers ?? [])];

        for(const transfer of transfers){uniqueTransfers.set(transfer.id, transfer)};
        for(const transfer of uniqueTransfers.values()){
            if(transfer.to === null){skippedTransfers++; continue;}
            const source = transfer.from.toLowerCase();
            const target = transfer.to.toLowerCase();
            nodes.set(source, {id : source, address : source});
            nodes.set(target, {id : target, address : target});
            edges.set(transfer.id, {
                id : transfer.id,
                source, 
                target,
                hash : transfer.hash,
                blockNumber : transfer.blockNumber,
                timestamp : transfer.timestamp,
                category : transfer.category,
                tokenAddress : transfer.tokenAddress,
                symbol : transfer.symbol,
                decimals : transfer.decimals,
                amountRaw : transfer.amountRaw,
                amount : transfer.amount,
            });
        }

        return {
            chainId : 1,
            rootAddress,
            nodes : Array.from(nodes.values()),
            edges : Array.from(edges.values()),
            pagination : {
                incoming : incoming ? {
                    nextPageKey : incoming.nextPageKey,
                    hasMore : incoming.hasMore,
                } : null,
                outgoing : outgoing ? {
                    nextPageKey : outgoing.nextPageKey,
                    hasMore : outgoing.hasMore,
                }:null
            },
            stats : {
                nodeCount : nodes.size,
                edgeCount : edges.size,
                skippedTransfers,
            }
        }

    }

}
