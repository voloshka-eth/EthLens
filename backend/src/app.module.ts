import {Module} from "@nestjs/common";
import {ConditionalModule, ConfigModule} from "@nestjs/config";
import {BlockchainModule} from "./blockchain/blockchain.module";
import { TransactionModule } from './transaction/transaction.module';
import { WalletModule } from './wallet/wallet.module';
import { GraphModule } from './graph/graph.module';
import { InvestigationModule } from './investigation/investigation.module';
import {APP_GUARD} from "@nestjs/core";
import { Throttle } from "@nestjs/throttler";
import {ThrottlerModule, ThrottlerGuard} from "@nestjs/throttler";

@Module({
    imports: [
        ConfigModule.forRoot({ isGlobal : true}),
        BlockchainModule,
        TransactionModule,
        WalletModule,
        GraphModule,
        InvestigationModule,
        ThrottlerModule.forRoot([{ttl : 60000, limit: 60}])
        ],
        providers: [{
        provide: APP_GUARD,
        useClass: ThrottlerGuard,},
        ],
    }
    
)

export class AppModule{}
