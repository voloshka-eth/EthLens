import {Controller, Get, Param, Query, BadRequestException} from '@nestjs/common';
import type {Address} from "viem";
import {GraphService} from "./graph.service";
import type {GraphQueryDto} from "./dto/graph.dto";

@Controller('graph')
export class GraphController {
    constructor(private readonly graphService : GraphService){}

    @Get("wallet/:address")
    getWalletGraph(@Param("address") address : string, @Query("direction") direction : unknown, @Query("category") category : unknown, @Query("limit") limit : unknown, @Query("pageKey") pageKey : unknown){
        if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {throw new BadRequestException('Invalid Ethereum address');};
        const selectedDirection = direction ?? "both";
        const selectedCategory = category ?? "all";
        const rawLimit = limit ?? "20";

        if(selectedDirection !== "in" && selectedDirection !== "out" && selectedDirection !== "both"){throw new BadRequestException("Invalid direction");};
        if(selectedCategory !== "all" && selectedCategory !== "erc20" && selectedCategory !== "eth"){throw new BadRequestException("Invalid category");};
        if(typeof rawLimit !== "string" || !/^\d+$/.test(rawLimit)){throw new BadRequestException("Invalid limit");};

        const parsedLimit = Number(rawLimit);
        if(parsedLimit < 1 || parsedLimit > 100){throw new BadRequestException("Limit must be between 1 and 100");};

        const query : GraphQueryDto = {
            direction : selectedDirection,
            category : selectedCategory,
            limit : parsedLimit,
        }

        if(pageKey !== undefined){
            if(typeof pageKey !== "string" || pageKey.length === 0 || pageKey.length > 512){throw new BadRequestException("Invalid pageKey");};
            if(selectedDirection === "both"){throw new BadRequestException("Pagination requires in or out direction");};
            query.pageKey = pageKey;
        }

        return this.graphService.getWalletGraph(address.toLowerCase() as Address, query);
    }
}
