import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import { getMessages, SendReplyRequestSchema, type CounselorRow } from '@msaada/shared';
import { decryptPhone } from '../lib/crypto.js';
import { logger, maskId } from '../lib/logger.js';
import type { MsaadaStore } from '../lib/store.js';
import type { WhatsAppClient } from '../lib/whatsapp.js';

export interface AuthVerifier {
  verifyBearerToken(token: string): Promise<{ userId: string } | null>;
}

export interface SendRouterDeps {
  store: MsaadaStore;
  whatsapp: WhatsAppClient;
  auth: AuthVerifier;
  phoneEncKey: string;
  defaultTemplateName: string;
  now?: () => Date;
}

interface AuthenticatedRequest extends Request {
  counselor?: CounselorRow;
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export function isWithin24HourWindow(
  lastUserMessageAt: string | null,
  now: Date = new Date(),
): boolean {
  if (!lastUserMessageAt) return false;
  const lastMs = new Date(lastUserMessageAt).getTime();
  if (Number.isNaN(lastMs)) return false;
  return now.getTime() - lastMs <= TWENTY_FOUR_HOURS_MS;
}

export function createSendRouter(deps: SendRouterDeps): Router {
  const router = express.Router();
  router.use(express.json({ limit: '64kb' }));

  const requireCounselor = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    const authHeader = req.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing bearer token' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Empty bearer token' });
      return;
    }

    try {
      const verified = await deps.auth.verifyBearerToken(token);
      if (!verified) {
        res.status(401).json({ error: 'Invalid or expired session token' });
        return;
      }

      const counselor = await deps.store.getActiveCounselor(verified.userId);
      if (!counselor) {
        res.status(403).json({ error: 'Forbidden: active counsellor account required' });
        return;
      }

      req.counselor = counselor;
      next();
    } catch (err) {
      logger.error('auth_verification_error', {
        message: err instanceof Error ? err.message : 'unknown',
      });
      res.status(401).json({ error: 'Authentication failed' });
    }
  };

  router.post('/api/send', requireCounselor, async (req: AuthenticatedRequest, res: Response) => {
    const counselor = req.counselor;
    if (!counselor) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const parsed = SendReplyRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation error',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { conversationId, mode, body, templateName } = parsed.data;
    const now = deps.now ? deps.now() : new Date();

    try {
      const conversation = await deps.store.getConversationById(conversationId);
      if (!conversation) {
        res.status(404).json({ error: 'Conversation not found' });
        return;
      }

      if (conversation.status === 'OPTED_OUT' || conversation.status === 'CLOSED') {
        res.status(409).json({
          error: 'CONVERSATION_CLOSED',
          message: 'Cannot send messages to a closed or opted-out conversation.',
        });
        return;
      }

      const withinWindow = isWithin24HourWindow(conversation.last_user_message_at, now);
      if (mode === 'text' && !withinWindow) {
        res.status(409).json({
          error: 'WINDOW_EXPIRED',
          message:
            'The 24-hour WhatsApp reply window has expired. Send an approved template message instead.',
        });
        return;
      }

      const secret = await deps.store.getContactSecret(conversationId);
      if (!secret) {
        res.status(409).json({
          error: 'CONTACT_UNAVAILABLE',
          message: 'Contact secret unavailable (user may have opted out).',
        });
        return;
      }

      // Decrypt phone strictly in server memory; NEVER log or return it
      const phoneE164 = decryptPhone(secret, deps.phoneEncKey);

      let storedBody = body ?? '';
      let waMessageId: string | undefined;

      if (mode === 'template') {
        const chosenTemplate = templateName ?? deps.defaultTemplateName;
        const sendRes = await deps.whatsapp.sendTemplate(phoneE164, chosenTemplate, [
          conversation.session_code,
        ]);
        waMessageId = sendRes.waMessageId;
        storedBody = `[Template: ${chosenTemplate}] Follow-up notice sent for ${conversation.session_code}.`;
      } else {
        const sendRes = await deps.whatsapp.sendText(phoneE164, storedBody);
        waMessageId = sendRes.waMessageId;
      }

      // If conversation was still WAITING_HUMAN, auto-claim it when counsellor replies
      let updatedStatus = conversation.status;
      if (conversation.status === 'WAITING_HUMAN') {
        await deps.store.updateConversation(conversationId, {
          status: 'HUMAN',
          assigned_counselor: counselor.user_id,
          claimed_at: conversation.claimed_at ?? now.toISOString(),
        });
        updatedStatus = 'HUMAN';
      }

      const message = await deps.store.insertMessage({
        conversation_id: conversationId,
        direction: 'out',
        sender_type: 'counselor',
        body: storedBody,
        is_private_note: false,
        wa_message_id: waMessageId ?? null,
      });

      await deps.store.writeAuditLog({
        actor: counselor.user_id,
        action: mode === 'template' ? 'COUNSELOR_SEND_TEMPLATE' : 'COUNSELOR_SEND_MESSAGE',
        target: conversationId,
        metadata: {
          session_code: conversation.session_code,
          mode,
        },
      });

      logger.info('counselor_message_sent', {
        conversationId: maskId(conversationId),
        counselorId: maskId(counselor.user_id),
        mode,
      });

      res.status(200).json({
        message,
        conversationStatus: updatedStatus,
      });
    } catch (err) {
      logger.error('send_api_error', {
        conversationId: maskId(conversationId),
        message: err instanceof Error ? err.message : 'unknown',
      });
      res.status(502).json({
        error: 'SEND_FAILED',
        message: 'Could not deliver the WhatsApp reply. Please try again.',
      });
    }
  });

  router.post(
    '/api/conversations/:id/close',
    requireCounselor,
    async (req: AuthenticatedRequest, res: Response) => {
      const counselor = req.counselor;
      if (!counselor) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }

      const rawId = req.params.id;
      const conversationId = Array.isArray(rawId) ? rawId[0] : rawId;
      if (!conversationId) {
        res.status(400).json({ error: 'Missing conversation id' });
        return;
      }

      const now = deps.now ? deps.now() : new Date();
      const nowIso = now.toISOString();

      try {
        const conversation = await deps.store.getConversationById(conversationId);
        if (!conversation) {
          res.status(404).json({ error: 'Conversation not found' });
          return;
        }

        if (conversation.status === 'CLOSED' || conversation.status === 'OPTED_OUT') {
          res.status(200).json({ ok: true, closedAt: conversation.closed_at ?? nowIso });
          return;
        }

        await deps.store.updateConversation(conversationId, {
          status: 'CLOSED',
          closed_at: nowIso,
        });

        await deps.store.insertMessage({
          conversation_id: conversationId,
          direction: 'out',
          sender_type: 'system',
          body: `Session closed by ${counselor.display_name}.`,
        });

        await deps.store.incrementDailyStat({
          date: nowIso.slice(0, 10),
          referralCompletedDelta: 1,
        });

        // Best-effort closing WhatsApp message if within the 24h window and secret exists
        if (isWithin24HourWindow(conversation.last_user_message_at, now)) {
          const secret = await deps.store.getContactSecret(conversationId);
          if (secret) {
            const phoneE164 = decryptPhone(secret, deps.phoneEncKey);
            const copy = getMessages(conversation.language);
            try {
              await deps.whatsapp.sendText(phoneE164, copy.chatClosedByCounselor);
            } catch (waErr) {
              logger.warn('closing_whatsapp_notify_failed', {
                conversationId: maskId(conversationId),
                message: waErr instanceof Error ? waErr.message : 'unknown',
              });
            }
          }
        }

        await deps.store.writeAuditLog({
          actor: counselor.user_id,
          action: 'COUNSELOR_CLOSE_CONVERSATION',
          target: conversationId,
          metadata: { session_code: conversation.session_code },
        });

        res.status(200).json({ ok: true, closedAt: nowIso });
      } catch (err) {
        logger.error('close_conversation_error', {
          conversationId: maskId(conversationId),
          message: err instanceof Error ? err.message : 'unknown',
        });
        res.status(500).json({ error: 'Failed to close conversation' });
      }
    },
  );

  return router;
}
