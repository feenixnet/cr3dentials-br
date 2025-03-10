import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import fastifyCookie from '@fastify/cookie';
import { ValidationPipe } from '@nestjs/common';
import fastifyHelmet from '@fastify/helmet';
import fastifyFormbody from '@fastify/formbody';
import fastifyRateLimit from '@fastify/rate-limit';
import compression from '@fastify/compress';
async function bootstrap() {
  const PORT = process.env.PORT ?? 3000;
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter(),
  );

  await app.register(fastifyCookie);
  await app.register(compression, { global: true });
  await app.register(fastifyHelmet, {});
  await app.register(fastifyRateLimit, {
    max: 100,
    timeWindow: '1m',
    errorResponseBuilder: (request, context) => {
      return {
        code: 429,
        error: 'Too Many Requests',
      };
    },
  });

  app.enableCors({
    origin: ['http://localhost:3000', 'https://app.cr3dentials.xyz'],
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  await app.listen(PORT, '0.0.0.0');
  console.log(`Server is running on port ${PORT}`);
}
bootstrap().catch((err) => {
  console.error(err);
});
