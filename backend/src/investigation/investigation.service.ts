import { Injectable } from '@nestjs/common';
import type {Address} from "viem";
import {GraphService} from "../graph/graph.service";
import type {GraphEdgeDto} from "../graph/dto/graph.dto";
import type {InvestigationDto, InvestigationExpansionDto, InvestigationNodeDto} from "./dto/investigation.dto";
import type {InvestigationQueryDTO} from "./dto/investigation-query.dto";

@Injectable()
export class InvestigationService {
    constructor(private readonly graphService : GraphService){}

    async investigate(
    address: Address,
    query: InvestigationQueryDTO
): Promise<InvestigationDto> {

    const rootAddress = address.toLowerCase();
    const queue: InvestigationNodeDto[] = [
        {
            id: rootAddress,
            address: rootAddress,
            depth: 0,
            expanded: false,
        },];

    const visited = new Set<string>([rootAddress,]);
    const edges = new Map<string, GraphEdgeDto>();
    const expansions: InvestigationExpansionDto[] = [];
    let head = 0;

    // BFS
    while (
        head < queue.length &&
        expansions.length < query.maxExpansions
    ) {
        const current = queue[head];
        if (!current || current.depth >= query.depth) {
            break;
        }
        head++;

        const graph = await this.graphService.getWalletGraph(current.address as Address,{direction: query.direction, category: query.category, limit: query.limit,});

        current.expanded = true;

        expansions.push({
            address: current.address,
            depth: current.depth,
            pagination: graph.pagination,
        });


        // Merge edges
        for (const edge of graph.edges) {edges.set(edge.id, edge);}


        // Discover new nodes
        for (const node of graph.nodes) {
            const normalized =
                node.address.toLowerCase();

            if (visited.has(normalized)) {
                continue;
            }

            visited.add(normalized);

            queue.push({
                id: normalized,
                address: normalized,
                depth: current.depth + 1,
                expanded: false,
            });
        }
    }

    const truncatedByBudget = queue.some(node => !node.expanded && node.depth < query.depth);

    const hasMoreTransfers = expansions.some(expansion => expansion.pagination.incoming?.hasMore === true || expansion.pagination.outgoing?.hasMore === true);

    return {
        chainId: 1,
        rootAddress,
        nodes: queue,
        edges: Array.from(edges.values()),
        expansions,
        stats: {
            nodeCount: queue.length,
            edgeCount: edges.size,
            expandedCount: expansions.length,
            maxDepthReached: Math.max(
                ...queue.map(node => node.depth)
            ),
            transferRequests:
                expansions.length *
                (query.direction === 'both' ? 2 : 1),
            truncatedByBudget,
            hasMoreTransfers,
        },
    };
}

}
//GPT-Sol 6.2 High