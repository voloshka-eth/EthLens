import type {GraphQueryDto} from "../../graph/dto/graph.dto";

export interface InvestigationQueryDTO{
    direction : GraphQueryDto["direction"];
    category : GraphQueryDto["category"];
    depth : number;
    limit : number;
    maxExpansions : number;
}