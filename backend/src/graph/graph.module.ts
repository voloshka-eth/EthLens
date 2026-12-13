import { Module } from '@nestjs/common';
import { GraphService } from './graph.service';
import { GraphController } from './graph.controller';
import {WalletModule} from "../wallet/wallet.module";

@Module({
  imports : [WalletModule],
  providers: [GraphService],
  controllers: [GraphController],
  exports : [GraphService]
})
export class GraphModule {}
