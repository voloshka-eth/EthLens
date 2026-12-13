import {Module} from "@nestjs/common";
import {ConditionalModule, ConfigModule} from "@nestjs/config";
import {BlockchainModule} from "./blockchain/blockchain.module";
import { TransactionModule } from './transaction/transaction.module';
import { WalletModule } from './wallet/wallet.module';
import { GraphModule } from './graph/graph.module';

@Module({
    imports: [
        ConfigModule.forRoot({ isGlobal : true}),
        BlockchainModule,
        TransactionModule,
        WalletModule,
        GraphModule,
        ],
    }
)

export class AppModule{}
