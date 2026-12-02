import express from 'express';
import { describe, expect, it } from 'vitest';
import { BUTTON_IDS } from '@msaada/shared';
import { decryptPhone, signMetaPayload } from '../lib/crypto.js';
import { MemoryStore } from '../lib/store.js';
import { invokeApp } from '../test-utils/invoke-app.js';
import { MockWhatsAppClient, type SentWhatsAppCall } from '../test-utils/mock-whatsapp.js';
import { createWebhookRouter } from './webhook.js';

function bodyOf(call: SentWhatsAppCall | undefined): string {
  if (!call || call.kind === 'template') return '';
  return call.body;
}

const APP_SECRET = 'test-meta-app-secret';
const VERIFY_TOKEN = 'test-verify-token';
const HASH_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const ENC_KEY = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

function makeWebhookPayload(
  from: string,
  waMessageId: string,
  content:
    | { type: 'text'; body: string }
    | { type: 'button_reply'; id: string; title: string }
    | { type: 'list_reply'; id: string; title: string },
): string {
  const message =
    content.type === 'text'
      ? {
          id: waMessageId,
          from,
          timestamp: String(Math.floor(Date.now() / 1000)),
          type: 'text',
          text: { body: content.body },
        }
      : content.type === 'button_reply'
        ? {
            id: waMessageId,
            from,
            timestamp: String(Math.floor(Date.now() / 1000)),
            type: 'interactive',
            interactive: {
              type: 'button_reply' as const,
              button_reply: { id: content.id, title: content.title },
            },
          }
        : {
            id: waMessageId,
            from,
            timestamp: String(Math.floor(Date.now() / 1000)),
            type: 'interactive',
            interactive: {
              type: 'list_reply' as const,
              list_reply: { id: content.id, title: content.title },
            },
          };

  return JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'waba-1',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              messages: [message],
            },
          },
        ],
      },
    ],
  });
}

function setupTestWebhook(nowDate = new Date('2026-12-02T09:00:00.000Z')) {
  const store = new MemoryStore();
  const whatsapp = new MockWhatsAppClient();
  const app = express();
  app.use(
    createWebhookRouter({
      store,
      whatsapp,
      verifyToken: VERIFY_TOKEN,
      appSecret: APP_SECRET,
      phoneHashSecret: HASH_SECRET,
      phoneEncKey: ENC_KEY,
      syncProcessing: true,
      now: () => nowDate,
    }),
  );

  const postSigned = async (rawPayload: string) => {
    const sig = signMetaPayload(rawPayload, APP_SECRET);
    return invokeApp(app, {
      method: 'POST',
      url: '/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': sig,
      },
      body: rawPayload,
    });
  };

  return { app, store, whatsapp, postSigned };
}

describe('Webhook routes & bot state machine', () => {
  it('verifies GET /webhook challenge when token matches and rejects mismatch', async () => {
    const { app } = setupTestWebhook();

    const ok = await invokeApp(app, {
      method: 'GET',
      url: `/webhook?hub.mode=subscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=12345`,
    });
    expect(ok.status).toBe(200);
    expect(ok.text).toBe('12345');

    const bad = await invokeApp(app, {
      method: 'GET',
      url: '/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345',
    });
    expect(bad.status).toBe(403);
  });

  it('rejects POST /webhook with invalid or tampered signature with 401', async () => {
    const { app, whatsapp } = setupTestWebhook();
    const payload = makeWebhookPayload('254712345678', 'wamid.1', { type: 'text', body: 'Hi' });

    const res = await invokeApp(app, {
      method: 'POST',
      url: '/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': 'sha256=' + '0'.repeat(64),
      },
      body: payload,
    });

    expect(res.status).toBe(401);
    expect(whatsapp.sent).toHaveLength(0);
  });

  it('ignores duplicate wa_message_id idempotently', async () => {
    const { whatsapp, postSigned } = setupTestWebhook();
    const payload = makeWebhookPayload('254712345678', 'wamid.dup.1', { type: 'text', body: 'Hi' });

    const r1 = await postSigned(payload);
    const r2 = await postSigned(payload);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(whatsapp.sent).toHaveLength(1);
  });

  it('routes a new user to information topics in 2 messages, returns disclaimer, and does not store BOT free text', async () => {
    const { store, whatsapp, postSigned } = setupTestWebhook();

    // Msg 1: New user says Hi -> Welcome + consent buttons
    await postSigned(makeWebhookPayload('254712345678', 'wamid.m1', { type: 'text', body: 'Hi' }));
    expect(whatsapp.sent[0]?.kind).toBe('buttons');
    expect(bodyOf(whatsapp.sent[0])).toContain('We do not ask for your name');

    // Msg 2: User replies "info" (or taps Continue -> Information) -> reaches Info menu in 2 messages
    await postSigned(
      makeWebhookPayload('254712345678', 'wamid.m2', { type: 'text', body: 'info' }),
    );
    expect(whatsapp.sent[1]?.kind).toBe('list');
    if (whatsapp.sent[1]?.kind === 'list') {
      expect(whatsapp.sent[1].rows.length).toBe(6);
    }

    // Msg 3: User selects Exam stress via keyword fallback "exam stress"
    await postSigned(
      makeWebhookPayload('254712345678', 'wamid.m3', {
        type: 'text',
        body: 'I have exam stress',
      }),
    );

    const textMsg = whatsapp.sent.find((m) => m.kind === 'text' && m.body.includes('Exam stress'));
    expect(textMsg).toBeDefined();
    if (textMsg?.kind === 'text') {
      expect(textMsg.body).toContain('Last verified:');
      expect(textMsg.body).toContain('This is not an emergency service.');
      expect(textMsg.body).toContain('PLACEHOLDER-VERIFY-1199');
    }

    // Privacy check: BOT mode never stored user's free-text message bodies
    expect(store.messages).toHaveLength(0);

    // Contact secret was encrypted and can be decrypted server-side
    const [conv] = Array.from(store.conversations.values());
    expect(conv).toBeDefined();
    const secret = await store.getContactSecret(conv!.id);
    expect(secret).not.toBeNull();
    expect(decryptPhone(secret!, ENC_KEY)).toBe('+254712345678');
  });

  it('handles unknown input and offers Talk to someone after 2 failures', async () => {
    const { whatsapp, postSigned } = setupTestWebhook();
    await postSigned(makeWebhookPayload('254712345678', 'wamid.u1', { type: 'text', body: 'Hi' }));
    await postSigned(
      makeWebhookPayload('254712345678', 'wamid.u2', {
        type: 'button_reply',
        id: BUTTON_IDS.CONSENT_CONTINUE,
        title: 'Continue',
      }),
    );

    await postSigned(
      makeWebhookPayload('254712345678', 'wamid.u3', { type: 'text', body: 'blabla1' }),
    );
    await postSigned(
      makeWebhookPayload('254712345678', 'wamid.u4', { type: 'text', body: 'blabla2' }),
    );

    const lastOffer = whatsapp.sent[whatsapp.sent.length - 1];
    expect(lastOffer?.kind).toBe('buttons');
    expect(bodyOf(lastOffer)).toContain('Talk to someone');
  });

  it('shows confidentiality notice before handoff and sets WAITING_HUMAN upon confirmation', async () => {
    // 09:00 UTC = 12:00 EAT (within Mon-Fri 8am-8pm)
    const { store, whatsapp, postSigned } = setupTestWebhook(new Date('2026-12-02T09:00:00.000Z'));

    await postSigned(makeWebhookPayload('254722111222', 'wamid.h1', { type: 'text', body: 'Hi' }));
    await postSigned(
      makeWebhookPayload('254722111222', 'wamid.h2', {
        type: 'button_reply',
        id: BUTTON_IDS.CONSENT_CONTINUE,
        title: 'Continue',
      }),
    );
    await postSigned(
      makeWebhookPayload('254722111222', 'wamid.h3', {
        type: 'button_reply',
        id: BUTTON_IDS.MENU_TALK,
        title: 'Talk to someone',
      }),
    );

    const noticeMsg = whatsapp.sent[whatsapp.sent.length - 1];
    expect(noticeMsg?.kind).toBe('buttons');
    expect(bodyOf(noticeMsg)).toContain('Your phone number is not shown to the counsellor');

    await postSigned(
      makeWebhookPayload('254722111222', 'wamid.h4', {
        type: 'button_reply',
        id: BUTTON_IDS.HANDOFF_CONFIRM,
        title: 'Yes, connect me',
      }),
    );

    const [conv] = Array.from(store.conversations.values());
    expect(conv?.status).toBe('WAITING_HUMAN');
    expect(conv?.handoff_requested_at).not.toBeNull();
    expect(conv?.session_code).toMatch(/^MS-\d{4}$/);

    const confirmMsg = whatsapp.sent[whatsapp.sent.length - 1];
    expect(confirmMsg?.kind).toBe('text');
    expect(bodyOf(confirmMsg)).toContain(conv!.session_code);
    expect(bodyOf(confirmMsg)).toContain('within 15 minutes');
  });

  it('triggers R9 risk escalation immediately and marks conversation Priority', async () => {
    const { store, whatsapp, postSigned } = setupTestWebhook();

    await postSigned(makeWebhookPayload('254733000111', 'wamid.r1', { type: 'text', body: 'Hi' }));
    await postSigned(
      makeWebhookPayload('254733000111', 'wamid.r2', {
        type: 'text',
        body: 'I feel hopeless and want to die',
      }),
    );

    const [conv] = Array.from(store.conversations.values());
    expect(conv?.risk_flag).toBe(true);
    expect(conv?.status).toBe('WAITING_HUMAN');
    expect(conv?.handoff_requested_at).not.toBeNull();

    const riskReply = whatsapp.sent[whatsapp.sent.length - 1];
    expect(bodyOf(riskReply)).toContain('PLACEHOLDER-VERIFY-1199');
    expect(bodyOf(riskReply)).toContain('Priority');
  });

  it('asks before ending human chat when user replies 0 or MENU, and deletes secret on STOP', async () => {
    const { store, whatsapp, postSigned } = setupTestWebhook();

    await postSigned(makeWebhookPayload('254744555666', 'wamid.s1', { type: 'text', body: 'Hi' }));
    await postSigned(
      makeWebhookPayload('254744555666', 'wamid.s2', { type: 'text', body: 'continue' }),
    );
    await postSigned(makeWebhookPayload('254744555666', 'wamid.s3', { type: 'text', body: '3' }));
    await postSigned(makeWebhookPayload('254744555666', 'wamid.s4', { type: 'text', body: 'yes' }));

    // Now in WAITING_HUMAN: reply 0 asks first
    await postSigned(makeWebhookPayload('254744555666', 'wamid.s5', { type: 'text', body: '0' }));
    const askEnd = whatsapp.sent[whatsapp.sent.length - 1];
    expect(askEnd?.kind).toBe('buttons');
    expect(bodyOf(askEnd)).toContain('end this chat');

    // Reply STOP deletes contact_secrets and marks OPTED_OUT
    await postSigned(
      makeWebhookPayload('254744555666', 'wamid.s6', { type: 'text', body: 'STOP' }),
    );
    const [conv] = Array.from(store.conversations.values());
    expect(conv?.status).toBe('OPTED_OUT');
    expect(await store.getContactSecret(conv!.id)).toBeNull();
  });
});
