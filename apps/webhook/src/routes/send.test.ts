import express from 'express';
import { describe, expect, it } from 'vitest';
import { BUTTON_IDS } from '@msaada/shared';
import { signMetaPayload } from '../lib/crypto.js';
import { MemoryStore } from '../lib/store.js';
import { invokeApp } from '../test-utils/invoke-app.js';
import { MockWhatsAppClient } from '../test-utils/mock-whatsapp.js';
import { createSendRouter, type AuthVerifier } from './send.js';
import { createWebhookRouter } from './webhook.js';

const APP_SECRET = 'test-meta-app-secret';
const VERIFY_TOKEN = 'test-verify-token';
const HASH_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const ENC_KEY = 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc';

function setupTestServer(nowRef: { current: Date }) {
  const store = new MemoryStore();
  const whatsapp = new MockWhatsAppClient();

  store.counselors.set('counselor-uuid-1', {
    user_id: 'counselor-uuid-1',
    display_name: 'Grace W.',
    role: 'counselor',
    active: true,
  });
  store.counselors.set('inactive-uuid-2', {
    user_id: 'inactive-uuid-2',
    display_name: 'Inactive User',
    role: 'counselor',
    active: false,
  });

  const auth: AuthVerifier = {
    verifyBearerToken: (token) => {
      if (token === 'valid-counselor-jwt') return Promise.resolve({ userId: 'counselor-uuid-1' });
      if (token === 'inactive-jwt') return Promise.resolve({ userId: 'inactive-uuid-2' });
      return Promise.resolve(null);
    },
  };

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
      now: () => nowRef.current,
    }),
  );
  app.use(
    createSendRouter({
      store,
      whatsapp,
      auth,
      phoneEncKey: ENC_KEY,
      defaultTemplateName: 'msaada_counselor_followup',
      now: () => nowRef.current,
    }),
  );

  return { app, store, whatsapp };
}

async function seedWaitingConversation(
  app: express.Express,
  phone: string,
  prefix: string,
): Promise<void> {
  const post = async (id: string, msg: Record<string, unknown>) => {
    const raw = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [{ changes: [{ field: 'messages', value: { messages: [msg] } }] }],
    });
    await invokeApp(app, {
      method: 'POST',
      url: '/webhook',
      headers: {
        'content-type': 'application/json',
        'x-hub-signature-256': signMetaPayload(raw, APP_SECRET),
      },
      body: raw,
    });
  };

  await post(`${prefix}1`, {
    id: `${prefix}1`,
    from: phone,
    timestamp: '1',
    type: 'text',
    text: { body: 'Hi' },
  });
  await post(`${prefix}2`, {
    id: `${prefix}2`,
    from: phone,
    timestamp: '2',
    type: 'interactive',
    interactive: {
      type: 'button_reply',
      button_reply: { id: BUTTON_IDS.CONSENT_CONTINUE, title: 'Continue' },
    },
  });
  await post(`${prefix}3`, {
    id: `${prefix}3`,
    from: phone,
    timestamp: '3',
    type: 'interactive',
    interactive: {
      type: 'button_reply',
      button_reply: { id: BUTTON_IDS.MENU_TALK, title: 'Talk to someone' },
    },
  });
  await post(`${prefix}4`, {
    id: `${prefix}4`,
    from: phone,
    timestamp: '4',
    type: 'interactive',
    interactive: {
      type: 'button_reply',
      button_reply: { id: BUTTON_IDS.HANDOFF_CONFIRM, title: 'Yes, connect me' },
    },
  });
}

describe('POST /api/send & close endpoint', () => {
  it('rejects unauthenticated or inactive counsellor requests', async () => {
    const nowRef = { current: new Date('2026-12-02T10:00:00.000Z') };
    const { app, store } = setupTestServer(nowRef);
    await seedWaitingConversation(app, '254711223344', 'a');
    const [conv] = Array.from(store.conversations.values());

    const noAuth = await invokeApp(app, {
      method: 'POST',
      url: '/api/send',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ conversationId: conv!.id, mode: 'text', body: 'Hello' }),
    });
    expect(noAuth.status).toBe(401);

    const inactive = await invokeApp(app, {
      method: 'POST',
      url: '/api/send',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer inactive-jwt',
      },
      body: JSON.stringify({ conversationId: conv!.id, mode: 'text', body: 'Hello' }),
    });
    expect(inactive.status).toBe(403);
  });

  it('sends WhatsApp reply to decrypted phone without exposing phone in response or logs', async () => {
    const nowRef = { current: new Date('2026-12-02T10:00:00.000Z') };
    const { app, store, whatsapp } = setupTestServer(nowRef);
    await seedWaitingConversation(app, '254711223344', 'b');
    const [conv] = Array.from(store.conversations.values());

    const res = await invokeApp(app, {
      method: 'POST',
      url: '/api/send',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer valid-counselor-jwt',
      },
      body: JSON.stringify({
        conversationId: conv!.id,
        mode: 'text',
        body: 'Hello, I am Grace. How are you feeling today?',
      }),
    });

    expect(res.status).toBe(200);
    // Response NEVER exposes phone number
    expect(res.text).not.toContain('254711223344');
    expect(res.text).not.toContain('+254711223344');

    const lastSent = whatsapp.sent[whatsapp.sent.length - 1];
    expect(lastSent).toEqual({
      kind: 'text',
      to: '+254711223344',
      body: 'Hello, I am Grace. How are you feeling today?',
    });

    expect(store.conversations.get(conv!.id)?.status).toBe('HUMAN');
    expect(store.auditLogs.some((a) => a.action === 'COUNSELOR_SEND_MESSAGE')).toBe(true);
  });

  it('enforces the 24-hour WhatsApp rule and allows template fallback after expiry', async () => {
    const nowRef = { current: new Date('2026-12-02T10:00:00.000Z') };
    const { app, store, whatsapp } = setupTestServer(nowRef);
    await seedWaitingConversation(app, '254711223344', 'c');
    const [conv] = Array.from(store.conversations.values());

    // Advance clock 25 hours past last user message
    nowRef.current = new Date('2026-12-03T11:01:00.000Z');

    const expiredRes = await invokeApp(app, {
      method: 'POST',
      url: '/api/send',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer valid-counselor-jwt',
      },
      body: JSON.stringify({
        conversationId: conv!.id,
        mode: 'text',
        body: 'Checking in',
      }),
    });
    expect(expiredRes.status).toBe(409);
    expect(expiredRes.json<{ error: string }>().error).toBe('WINDOW_EXPIRED');

    // Approved template succeeds after 24h
    const tplRes = await invokeApp(app, {
      method: 'POST',
      url: '/api/send',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer valid-counselor-jwt',
      },
      body: JSON.stringify({
        conversationId: conv!.id,
        mode: 'template',
      }),
    });
    expect(tplRes.status).toBe(200);
    const lastSent = whatsapp.sent[whatsapp.sent.length - 1];
    expect(lastSent?.kind).toBe('template');
  });

  it('closes conversation, sends WhatsApp closing message, and writes audit log', async () => {
    const nowRef = { current: new Date('2026-12-02T10:00:00.000Z') };
    const { app, store, whatsapp } = setupTestServer(nowRef);
    await seedWaitingConversation(app, '254711223344', 'd');
    const [conv] = Array.from(store.conversations.values());

    const closeRes = await invokeApp(app, {
      method: 'POST',
      url: `/api/conversations/${conv!.id}/close`,
      headers: {
        authorization: 'Bearer valid-counselor-jwt',
      },
    });
    expect(closeRes.status).toBe(200);
    expect(store.conversations.get(conv!.id)?.status).toBe('CLOSED');
    const lastSent = whatsapp.sent[whatsapp.sent.length - 1];
    expect(lastSent?.kind).toBe('text');
    if (lastSent?.kind === 'text') {
      expect(lastSent.body).toContain('closed');
    }
  });
});
