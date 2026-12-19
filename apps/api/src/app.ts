import cors from 'cors';
import express, { type Express } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { env, type AppConfig } from './config/env.js';
import {
  errorHandlerMiddleware,
  httpLoggerMiddleware,
  loggingService,
  notFoundHandler,
  requestContextMiddleware,
} from './logging/index.js';
import { apiV1Router } from './routes/index.js';

export interface CreateAppOptions {
  config?: AppConfig;
  enableRateLimit?: boolean;
  configureRoutes?: (app: Express) => void;
}

export function resolveExpressTrustProxy(setting: string): boolean | number | string | string[] {
  const trimmed = setting.trim();
  if (trimmed === 'false' || trimmed === '') return false;
  if (trimmed === 'true') return true;
  if (/^\d+$/.test(trimmed)) return Number.parseInt(trimmed, 10);
  if (trimmed.includes(',')) {
    return trimmed
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
  return trimmed;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const cfg = options.config ?? env;
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', resolveExpressTrustProxy(cfg.EXPRESS_TRUST_PROXY));

  // Request context & HTTP observability middleware first so even rejected requests are traced
  app.use(requestContextMiddleware);
  app.use(httpLoggerMiddleware);

  app.use(helmet());
  app.use(
    cors({
      origin: cfg.WEB_URL === '*' ? true : cfg.WEB_URL.split(',').map((o) => o.trim()),
      credentials: true,
    }),
  );

  if (options.enableRateLimit ?? cfg.NODE_ENV !== 'test') {
    app.use(
      rateLimit({
        windowMs: 60_000,
        max: 300,
        standardHeaders: true,
        legacyHeaders: false,
        handler: (req, res) => {
          void loggingService.recordSecurityEvent({
            eventType: 'RATE_LIMIT_EXCEEDED',
            severity: 'MEDIUM',
            description: 'Client exceeded API rate limit threshold',
            endpoint: req.originalUrl,
            httpMethod: req.method,
          });
          res.status(429).json({
            success: false,
            data: null,
            error: {
              code: 'RATE_LIMIT_EXCEEDED',
              message: 'Too many requests, please try again later.',
            },
          });
        },
      }),
    );
  }

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  app.use('/api/v1', apiV1Router);
  app.get('/health', (_req, res) => {
    res.redirect(307, '/api/v1/health');
  });

  if (options.configureRoutes) {
    options.configureRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(errorHandlerMiddleware);

  return app;
}

export const app = createApp();
