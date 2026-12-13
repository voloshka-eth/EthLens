import {Controller, Get, Param, BadRequestException, Query} from '@nestjs/common';
import type {Address} from "viem";
import type {TransferQueryDTO} from "./dto/transfer-query.dto";
import {WalletService} from "./wallet.service";

@Controller('wallets')
export class WalletController {
    constructor(private readonly walletService : WalletService){}

    //Hash has 64 hex symbols — 66 include 0x; Address has 40 hex symbols — 42 include 0x;
    private validateAddress(value : unknown):Address{
        if(typeof value !== 'string' || value.length !== 42 || !/^0x[0-9a-fA-F]{40}$/.test(value)){
            throw new BadRequestException("Invalid Ethereum address");
        }

        return value.toLowerCase() as Address;
    }

    @Get(":address/balance")
    getBalance(@Param("address") address : string){
        return this.walletService.getBalance(this.validateAddress(address));
    }


    //temp
    @Get(':address/transfers/test')
testTransfers(@Param('address') address: string) {
    return this.walletService.testTransfers(this.validateAddress(address));
    }

    @Get(':address/transfers')  
    getTransfers(@Param('address') address: string, @Query('direction') direction: unknown, @Query('category') category: unknown, @Query('limit') limit: unknown, @Query('pageKey') pageKey: unknown, @Query('tokenAddress') tokenAddress: unknown,){
        const wallet = this.validateAddress(address);
        const selectedDirection = direction ?? "out";
        const selectedCategory = category ?? "all";
        const rawLimit = limit ?? 20;
        
        if(selectedDirection !== "in" && selectedDirection !== "out"){throw new BadRequestException("Invalid direction");}
        if (selectedCategory !== 'all' && selectedCategory !== 'eth' && selectedCategory !== 'erc20') {throw new BadRequestException('Invalid category');}
        if (typeof rawLimit !== 'string' || !/^\d+$/.test(rawLimit)){throw new BadRequestException('Limit must be an integer');}
        
        const parsedLimit = Number(rawLimit);
        if(parsedLimit < 1 || parsedLimit > 100){throw new BadRequestException("Limit must be between 1 and 100");}
        
        const query : TransferQueryDTO = {
            direction : selectedDirection,
            category : selectedCategory,
            limit : parsedLimit,
        }
        
        if(pageKey !== undefined){
            if(typeof pageKey !== "string" || pageKey.length === 0 || pageKey.length > 512){throw new BadRequestException("Invalid pageKey");}
            query.pageKey = pageKey;
        }
        if(tokenAddress !== undefined){
            if(selectedCategory !== "erc20"){throw new BadRequestException("Token filter requires category=erc20")};
            query.tokenAddress = this.validateAddress(tokenAddress);
        }

        return this.walletService.getTransfer(wallet, query);
    }
}
