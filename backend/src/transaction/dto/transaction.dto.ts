import {ReceiptDTO} from "./receipt.dto"
import {Erc20TransferDTO} from "./erc20-transfer.dto"

export interface TransactionDTO{
    chainId : number;
    hash : string;
    from : string;
    to : string | null;
    valueWei : string;
    valueEth : string;
    blockNumber : string | null; //in case that transaction pending 
    gasLimit : string;
    gasPriceWei : string | null;
    nonce : number;
    input : string;
    type : string;
    receipt : ReceiptDTO | null;
    tokenTransfers : Erc20TransferDTO[] | null;
}