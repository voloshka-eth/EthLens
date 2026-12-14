export interface ReceiptDTO{
    status : 'success' | 'reverted' | 'unknown';
    blockHash : string;
    transactionIndex : number | null;
    gasUsed : string | null;
    effectiveGasPriceWei : string | null;
    executionFeeWei : string | null;
    blobFeeWei : string | null;
    feeWei : string | null;
    feeEth : string | null;
    contractAddress : string | null;
    logsCount : number | null;
}