import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
    const app = await NestFactory.create(AppModule);
    app.enableCors({
        origin: [
            'http://localhost:5173',
            'http://127.0.0.1:5173',
            'http://localhost:8080',
        ],
        methods: ['GET', 'OPTIONS'],
        credentials: false,});
    await app.listen(80, '127.0.0.1');
    console.log('EthLens API running at http://localhost');
}

bootstrap();