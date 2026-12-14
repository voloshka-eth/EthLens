import {Controller, Get, Param, Query, BadRequestException,} from '@nestjs/common';
import type { Address } from 'viem';
import {InvestigationService} from './investigation.service';
import type {InvestigationQueryDTO} from './dto/investigation-query.dto';
import { Throttle } from '@nestjs/throttler';


@Throttle({default: {limit : 6, ttl : 60000,}})
@Controller('investigations')
export class InvestigationController {
    constructor(private readonly investigationService : InvestigationService){}
    @Get(':address')
    investigate(@Param('address') address: string, @Query('direction') direction: unknown, @Query('category') category: unknown, @Query('depth') depth: unknown, @Query('limit') limit: unknown, @Query('maxExpansions') maxExpansions: unknown,) {
        if (!/^0x[0-9a-fA-F]{40}$/.test(address)){throw new BadRequestException('Invalid Ethereum address');}
        
        const selectedDirection = direction ?? 'both';
        const selectedCategory = category ?? 'all';

        if (selectedDirection !== 'in' && selectedDirection !== 'out' && selectedDirection !== 'both'){throw new BadRequestException('Invalid direction');}


        if (selectedCategory !== 'all' && selectedCategory !== 'eth' && selectedCategory !== 'erc20'){throw new BadRequestException('Invalid category');}


        const query: InvestigationQueryDTO = {
            direction: selectedDirection,
            category: selectedCategory,
            depth: this.parseInteger(depth, 2, 1, 3, 'depth'),
            limit: this.parseInteger(limit, 5, 1, 20, 'limit'),
            maxExpansions: this.parseInteger(
                maxExpansions,
                8, 1, 15,
                'maxExpansions'),};

        return this.investigationService.investigate(address.toLowerCase() as Address,query);
    }

    private parseInteger(value: unknown, defaultValue: number, min: number, max: number, name: string): number {
        const raw = value ?? defaultValue.toString();
        if (typeof raw !== 'string' || !/^\d+$/.test(raw)){throw new BadRequestException(`${name} must be an integer`);}
        const parsed = Number(raw);
        if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max){throw new BadRequestException(`${name} must be between ${min} and ${max}`);}

        return parsed;
    }
}