import type {GraphDto, GraphNodeDto, GraphEdgeDto} from '../../graph/dto/graph.dto';

export interface InvestigationNodeDto
    extends GraphNodeDto {
    depth: number;
    expanded: boolean;
}

export interface InvestigationExpansionDto {
    address: string;
    depth: number;
    pagination: GraphDto['pagination'];
}

export interface InvestigationDto {
    chainId: number;
    rootAddress: string;
    nodes: InvestigationNodeDto[];
    edges: GraphEdgeDto[];
    expansions: InvestigationExpansionDto[];
    stats: {
        nodeCount: number;
        edgeCount: number;
        expandedCount: number;
        maxDepthReached: number;
        transferRequests: number;
        truncatedByBudget: boolean;
        hasMoreTransfers: boolean;
    };
}