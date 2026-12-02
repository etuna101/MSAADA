import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from './lib/logger.js';
import type { MsaadaStore } from './lib/store.js';
import type { WhatsAppClient } from './lib/whatsapp.js';
import { createAdminRouter } from './routes/admin.js';
import { createSendRouter, type AuthVerifier } from './routes/send.js';
import { createWebhookRouter } from './routes/webhook.js';

export interface AppConfig {
  store: MsaadaStore;
  whatsapp: WhatsAppClient;
  auth: AuthVerifier;
  supabaseAdmin?: SupabaseClient;
  dashboardOrigin: string;
  verifyToken: string;
  appSecret: string;
  phoneHashSecret: string;
  phoneEncKey: string;
  defaultTemplateName: string;
  syncWebhookProcessing?: boolean;
  disableRateLimit?: boolean;
}

export function createApp(config: AppConfig): Express {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  const allowedOrigins = config.dashboardOrigin
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Not allowed by CORS'));
        }
      },
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }),
  );

  if (!config.disableRateLimit) {
    const webhookLimiter = rateLimit({
      windowMs: 60 * 1000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many webhook requests' },
    });

    const apiLimiter = rateLimit({
      windowMs: 60 * 1000,
      max: 120,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many API requests' },
    });

    app.use('/webhook', webhookLimiter);
    app.use('/api', apiLimiter);
  }

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: 'msaada-webhook',
      timestamp: new Date().toISOString(),
    });
  });

  app.use(
    createWebhookRouter({
      store: config.store,
      whatsapp: config.whatsapp,
      verifyToken: config.verifyToken,
      appSecret: config.appSecret,
      phoneHashSecret: config.phoneHashSecret,
      phoneEncKey: config.phoneEncKey,
      syncProcessing: config.syncWebhookProcessing,
    }),
  );

  app.use(
    createSendRouter({
      store: config.store,
      whatsapp: config.whatsapp,
      auth: config.auth,
      phoneEncKey: config.phoneEncKey,
      defaultTemplateName: config.defaultTemplateName,
    }),
  );

  app.use(
    createAdminRouter({
      store: config.store,
      auth: config.auth,
      supabaseAdmin: config.supabaseAdmin,
    }),
  );

  // Global safe error handler — never leak raw error stacks or secrets
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const msg = err instanceof Error ? err.message : 'Unexpected server error';
    logger.error('unhandled_express_error', { message: msg });
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
