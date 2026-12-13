import type {WalletTransferDTO} from "./wallet-transfer.dto";

export interface WalletTransfersDTO{
    chainId : number;
    address : string;
    direction : "in" | "out";
    count : number;
    transfers : WalletTransferDTO[];
    nextPageKey : string | null;
    hasMore : boolean;
}