import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule, AppOptions } from './app.module';
import { ApiExceptionFilter } from './common/api-error.filter';
import { bodyErrorHandler, noStore, rateLimit } from './common/http';

// Builds the HTTP app. Caller calls listen() or init(). Logging is off so keys never reach logs.
export async function createApp(opts: AppOptions): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(opts), {
    bodyParser: false,
    logger: false,
  });
  app.use(noStore);
  app.use('/api', rateLimit(opts.rateLimitPerMinute));
  app.useBodyParser('json', { limit: '7mb' });
  app.use(bodyErrorHandler);
  app.useGlobalFilters(new ApiExceptionFilter());
  return app;
}
