import express, { type Request, type Response, type Router } from 'express';
import { WhatsAppWebhookPayloadSchema, type WhatsAppWebhookPayload } from '@msaada/shared';
import {
  computeAnonymousId,
  encryptPhone,
  normalizeE164,
  verifyMetaSignature,
} from '../lib/crypto.js';
import { logger, maskId } from '../lib/logger.js';
import type { MsaadaStore } from '../lib/store.js';
import type { WhatsAppClient } from '../lib/whatsapp.js';
import { processBotOrHumanMessage } from '../bot/engine.js';

export interface WebhookRouterDeps {
  store: MsaadaStore;
  whatsapp: WhatsAppClient;
  verifyToken: string;
  appSecret: string;
  phoneHashSecret: string;
  phoneEncKey: string;
  syncProcessing?: boolean;
  now?: () => Date;
}

export async function processWebhookPayload(
  payload: WhatsAppWebhookPayload,
  deps: Pick<WebhookRouterDeps, 'store' | 'whatsapp' | 'phoneHashSecret' | 'phoneEncKey' | 'now'>,
): Promise<void> {
  for (const entry of payload.entry) {
    for (const change of entry.changes) {
      const messages = change.value.messages ?? [];
      for (const inbound of messages) {
        const isFresh = await deps.store.markWebhookProcessed(inbound.id);
        if (!isFresh) {
          logger.info('webhook_duplicate_ignored', { waMessageId: maskId(inbound.id) });
          continue;
        }

        const phoneE164 = normalizeE164(inbound.from);
        const anonymousId = computeAnonymousId(phoneE164, deps.phoneHashSecret);
        const encryptedSecret = encryptPhone(phoneE164, deps.phoneEncKey);

        const { conversation, isNew } = await deps.store.findOrCreateConversation(
          anonymousId,
          encryptedSecret,
        );

        await processBotOrHumanMessage({
          conversation,
          isNew,
          phoneE164,
          inbound,
          store: deps.store,
          whatsapp: deps.whatsapp,
          now: deps.now ? deps.now() : new Date(),
        });
      }
    }
  }
}

export function createWebhookRouter(deps: WebhookRouterDeps): Router {
  const router = express.Router();

  // Meta Webhook Verification Challenge
  router.get('/webhook', (req: Request, res: Response) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (mode === 'subscribe' && token === deps.verifyToken && typeof challenge === 'string') {
      logger.info('webhook_verified');
      res.status(200).type('text/plain').send(challenge);
      return;
    }

    logger.warn('webhook_verification_failed');
    res.sendStatus(403);
  });

  // Meta Webhook Inbound Events (raw body required for HMAC-SHA256 verification)
  router.post(
    '/webhook',
    express.raw({ type: 'application/json', limit: '1mb' }),
    async (req: Request, res: Response) => {
      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {}));

      const signatureHeader = req.header('x-hub-signature-256');
      if (!verifyMetaSignature(rawBody, signatureHeader, deps.appSecret)) {
        logger.warn('webhook_invalid_signature');
        res.status(401).json({ error: 'Invalid signature' });
        return;
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawBody.toString('utf8'));
      } catch {
        res.status(400).json({ error: 'Invalid JSON payload' });
        return;
      }

      const validated = WhatsAppWebhookPayloadSchema.safeParse(parsedJson);
      if (!validated.success) {
        res.status(400).json({ error: 'Invalid webhook payload shape' });
        return;
      }

      if (deps.syncProcessing) {
        try {
          await processWebhookPayload(validated.data, deps);
          res.status(200).send('EVENT_RECEIVED');
        } catch (err) {
          logger.error('webhook_processing_error', {
            message: err instanceof Error ? err.message : 'unknown',
          });
          res.status(500).json({ error: 'Processing error' });
        }
        return;
      }

      // Respond 200 quickly to Meta, then process asynchronously
      res.status(200).send('EVENT_RECEIVED');
      setImmediate(() => {
        void processWebhookPayload(validated.data, deps).catch((err: unknown) => {
          logger.error('webhook_async_processing_error', {
            message: err instanceof Error ? err.message : 'unknown',
          });
        });
      });
    },
  );

  return router;
}
