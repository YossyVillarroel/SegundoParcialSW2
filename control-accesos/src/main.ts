import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module.js';
import { AccessErrorsFilter } from './adapters/in/rest/errors.filter.js';
async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn', 'log'] });
  app.enableCors({ origin: ['http://localhost:4200', 'http://localhost:4300'],
    methods: ['GET', 'POST', 'OPTIONS'], allowedHeaders: ['Authorization', 'Content-Type'] });
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
  app.useGlobalFilters(new AccessErrorsFilter());
  app.enableShutdownHooks();
  await app.listen(3000, '0.0.0.0');
}
bootstrap().catch(() => { console.error('No se pudo iniciar Control de Accesos.'); process.exitCode = 1; });
