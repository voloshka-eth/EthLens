import { Module } from '@nestjs/common';
import { TransactionService } from './transaction.service';
import { TransactionController } from './transaction.controller';
import {BlockchainModule} from "../blockchain/blockchain.module"

@Module({
  imports: [BlockchainModule],
  providers: [TransactionService],
  controllers: [TransactionController],
  exports : [TransactionService]
})
export class TransactionModule {}
