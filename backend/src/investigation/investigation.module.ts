import { Module } from '@nestjs/common';
import { InvestigationService } from './investigation.service';
import { InvestigationController } from './investigation.controller';
import {GraphModule} from "../graph/graph.module";

@Module({
  imports : [GraphModule],
  providers: [InvestigationService],
  controllers: [InvestigationController],
  exports : [InvestigationService]
})
export class InvestigationModule {}
