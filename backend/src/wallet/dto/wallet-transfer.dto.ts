export interface WalletTransferDTO{
    id : string;
    hash : string,
    blockNumber : string;
    timestamp : string | null;
    from : string;
    to : string | null;
    counterparty : string | null;
    direction : "in" | "out" | "self";
    category : "external" | "internal" | "erc20";
    tokenAddress : string | null;
    symbol : string | null;
    decimals : number | null;
    amountRaw : string | null;
    amount : string | null;
}