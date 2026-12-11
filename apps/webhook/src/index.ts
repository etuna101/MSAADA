import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import express, { type Router } from 'express';
import cron from 'node-cron';
import { createApp } from './app.js';
import { logger } from './lib/logger.js';
import { SupabaseStore } from './lib/store.js';
import { MetaWhatsAppClient } from './lib/whatsapp.js';
import type { AuthVerifier } from './routes/send.js';

// Load local .env and monorepo root .env when running via pnpm workspace scripts
for (const candidate of [
  resolve(process.cwd(), '.env'),
  resolve(import.meta.dirname, '../../../.env'),
]) {
  if (existsSync(candidate)) {
    dotenv.config({ path: candidate });
  }
}

export function createHealthRouter(): Router {
  const router = express.Router();
  router.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'msaada-webhook' });
  });
  return router;
}

function requireEnv(name: string): string {
  const val = process.env[name]?.trim();
  if (!val) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return val;
}

function startServer(): void {
  const supabaseUrl = requireEnv('SUPABASE_URL');
  const supabaseServiceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  const whatsappToken = requireEnv('WHATSAPP_TOKEN');
  const phoneNumberId = requireEnv('WHATSAPP_PHONE_NUMBER_ID');
  const verifyToken = requireEnv('WHATSAPP_VERIFY_TOKEN');
  const appSecret = requireEnv('WHATSAPP_APP_SECRET');
  const phoneHashSecret = requireEnv('PHONE_HASH_SECRET');
  const phoneEncKey = requireEnv('PHONE_ENC_KEY');

  const dashboardOrigin = process.env.DASHBOARD_ORIGIN ?? 'http://localhost:5173';
  const defaultTemplateName =
    process.env.WHATSAPP_TEMPLATE_REENGAGE_NAME ?? 'msaada_counselor_followup';
  const fallbackHelpline = process.env.NATIONAL_HELPLINE_FALLBACK ?? 'PLACEHOLDER-VERIFY-1199';
  const retentionDays = Number(process.env.RETENTION_DAYS ?? 30);
  const port = Number(process.env.PORT ?? 3001);

  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const store = new SupabaseStore(supabaseAdmin, fallbackHelpline, retentionDays);
  const whatsapp = new MetaWhatsAppClient(whatsappToken, phoneNumberId);

  const auth: AuthVerifier = {
    verifyBearerToken: async (token: string) => {
      const { data, error } = await supabaseAdmin.auth.getUser(token);
      if (error || !data.user) return null;
      return { userId: data.user.id };
    },
  };

  const app = createApp({
    store,
    whatsapp,
    auth,
    supabaseAdmin,
    dashboardOrigin,
    verifyToken,
    appSecret,
    phoneHashSecret,
    phoneEncKey,
    defaultTemplateName,
  });

  // Daily data-retention cron job at 02:00 UTC (05:00 EAT)
  cron.schedule('0 2 * * *', () => {
    void store
      .purgeExpiredMessages(retentionDays)
      .then((purged) => {
        logger.info('retention_cron_completed', { purgedConversations: purged });
      })
      .catch((err: unknown) => {
        logger.error('retention_cron_failed', {
          message: err instanceof Error ? err.message : 'unknown',
        });
      });
  });

  app.listen(port, () => {
    logger.info('webhook_server_started', { port });
  });
}

if (process.env.NODE_ENV !== 'test') {
  startServer();
}
