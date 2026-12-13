export type GraphDirection = 'in' | 'out' | 'both';

export interface GraphQueryDto {
    direction: GraphDirection;
    category: 'all' | 'eth' | 'erc20';
    limit: number;
    pageKey?: string;
}

export interface GraphNodeDto {
    id: string;
    address: string;
}

export interface GraphEdgeDto {
    id: string;

    source: string;
    target: string;

    hash: string;
    blockNumber: string;
    timestamp: string | null;

    category: 'external' | 'internal' | 'erc20';

    tokenAddress: string | null;
    symbol: string | null;
    decimals: number | null;

    amountRaw: string | null;
    amount: string | null;
}

export interface GraphPageDto {
    nextPageKey: string | null;
    hasMore: boolean;
}

export interface GraphDto {
    chainId: number;
    rootAddress: string;

    nodes: GraphNodeDto[];
    edges: GraphEdgeDto[];

    pagination: {
        incoming: GraphPageDto | null;
        outgoing: GraphPageDto | null;
    };

    stats: {
        nodeCount: number;
        edgeCount: number;
        skippedTransfers: number;
    };
}