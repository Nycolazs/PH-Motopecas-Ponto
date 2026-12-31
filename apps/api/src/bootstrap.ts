import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { PRODUCT_NAME } from '@ph-ponto/shared';
import helmet from 'helmet';

import type { EnvironmentVariables } from './config/environment.js';
import { isLocalOrPrivateNetworkOrigin, webAllowedOrigins } from './config/allowed-origins.js';
import { ApiExceptionFilter } from './http/api-exception.filter.js';
import { createValidationPipe } from './http/validation.js';
import { IDENTITY_KEY_HEADER } from './identity/identity-client.guard.js';

export function configureApplication(app: NestExpressApplication): void {
  const config = app.get(ConfigService<EnvironmentVariables, true>);
  const allowedOrigins = new Set(['ph-ponto://app', ...webAllowedOrigins(config)]);
  const isDev = config.get('NODE_ENV', { infer: true }) !== 'production';

  // Behind the Cloudflare Tunnel every request reaches the API from the Docker
  // gateway; trusting only that hop lets the audit trail tell the real client IPs apart.
  const trustedProxies = config.get('TRUST_PROXY_ADDRESSES', { infer: true });
  app.set(
    'trust proxy',
    trustedProxies !== undefined
      ? trustedProxies
          .split(',')
          .map((entry) => entry.trim())
          .filter((entry) => entry.length > 0)
      : config.get('TRUST_PROXY_COUNT', { infer: true }),
  );
  app.useBodyParser('json', { limit: '10mb' });
  app.useBodyParser('urlencoded', { extended: true, limit: '10mb' });
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.enableCors({
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Authorization',
      'Content-Type',
      'Idempotency-Key',
      'X-Request-Id',
      'X-CSRF-Protection',
    ],
    exposedHeaders: ['Idempotency-Replayed', 'X-Request-Id'],
    maxAge: 600,
    origin: (origin, callback) => {
      if (
        origin === undefined ||
        allowedOrigins.has(origin) ||
        (isDev && isLocalOrPrivateNetworkOrigin(origin))
      ) {
        callback(null, true);
        return;
      }

      callback(
        new ForbiddenException({
          code: 'CORS_ORIGIN_FORBIDDEN',
          message: 'Origem não permitida.',
        }),
        false,
      );
    },
  });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableShutdownHooks();

  if (config.get('SWAGGER_ENABLED', { infer: true })) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle(`${PRODUCT_NAME} API`)
      .setDescription(`API interna do ${PRODUCT_NAME} (controle de ponto e RH).`)
      .setVersion('0.1.0')
      .addBearerAuth()
      .addApiKey({ type: 'apiKey', in: 'header', name: IDENTITY_KEY_HEADER }, 'identity-key')
      .build();
    SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, swaggerConfig), {
      customSiteTitle: `${PRODUCT_NAME} API`,
    });
  }
}
