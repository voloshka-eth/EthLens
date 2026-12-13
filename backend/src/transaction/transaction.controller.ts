import {Controller, Get, Param, BadRequestException } from '@nestjs/common';
import type {Hash} from "viem";
import {TransactionService} from "./transaction.service"

@Controller('transaction')
export class TransactionController {
    constructor(private readonly transactionService : TransactionService){}
    @Get(':hash')
    getTransaction(@Param('hash') hash : string){
        if(!/^0x[0-9a-fA-f]{64}$/.test(hash)){
            throw new BadRequestException("Invalid transaction hash");
        }
        return this.transactionService.getTransaction(hash as Hash);
    }

}
