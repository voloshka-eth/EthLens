import type {Address} from "viem";

export interface TransferQueryDTO{
    direction : "in" | "out";
    category : "all" | "eth" | "erc20";
    limit : number;
    pageKey?: string;
    tokenAddress?: Address;  
}