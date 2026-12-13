export interface Erc20TransferDTO{
    tokenAddress : string;
    symbol : string  | null;
    decimals : number | null;
    from : string;
    to : string;
    amountRaw : string;
    amount : string | null;
    logIndex : number;
}