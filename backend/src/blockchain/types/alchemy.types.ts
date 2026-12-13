import type {
    Address,
    Hash,
    Hex,
} from 'viem';

export type TransferCategory =
    | 'external'
    | 'internal'
    | 'erc20';

export interface AlchemyTransferParams {
    fromBlock: Hex;
    toBlock: 'latest';
    fromAddress?: Address;
    toAddress?: Address;
    category: TransferCategory[];
    contractAddresses?: Address[];
    withMetadata: boolean;
    excludeZeroValue: boolean;
    order: 'asc' | 'desc';
    maxCount: Hex;
    pageKey?: string;
}

export interface AlchemyTransfer {
    uniqueId: string;
    hash: Hash;
    blockNum: Hex;
    from: Address;
    to: Address | null;
    category: TransferCategory;
    asset: string | null;

    rawContract: {
        address: Address | null;
        value: Hex | null;
        decimal: Hex | null;
    };

    metadata?: {
        blockTimestamp: string;
    };
}

export interface AlchemyTransferResponse {
    transfers: AlchemyTransfer[];
    pageKey?: string | null;
}

export type AlchemyRpcSchema = [
    {
        Method: 'alchemy_getAssetTransfers';
        Parameters: [AlchemyTransferParams];
        ReturnType: AlchemyTransferResponse;
    }
];