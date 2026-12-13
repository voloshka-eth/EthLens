export interface ReceiptDTO{
    status : 'success' | 'reverted' | 'unknown';
    blockHash : string;
    transactionIndex : number;
    gasUsed : string;
    effectiveGasPriceWei : string;
    executionFeeWei : string;
    blobFeeWei : string | null;
    feeWei : string | null;
    feeEth : string | null;
    contractAddress : string | null;
    logsCount : number;
}