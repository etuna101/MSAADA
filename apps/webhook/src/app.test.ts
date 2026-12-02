import { describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { MemoryStore } from './lib/store.js';
import { invokeApp } from './test-utils/invoke-app.js';
import { MockWhatsAppClient } from './test-utils/mock-whatsapp.js';

describe('createApp security headers, CORS, and retention', () => {
  it('sets Helmet security headers and enforces CORS origin', async () => {
    const store = new MemoryStore();
    const app = createApp({
      store,
      whatsapp: new MockWhatsAppClient(),
      auth: { verifyBearerToken: () => Promise.resolve(null) },
      dashboardOrigin: 'https://msaada-dashboard.vercel.app',
      verifyToken: 'v',
      appSecret: 's',
      phoneHashSecret: '0123456789abcdef0123456789abcdef',
      phoneEncKey: 'a'.repeat(64),
      defaultTemplateName: 'msaada_counselor_followup',
      disableRateLimit: true,
    });

    const health = await invokeApp(app, {
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://msaada-dashboard.vercel.app' },
    });
    expect(health.status).toBe(200);
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['access-control-allow-origin']).toBe(
      'https://msaada-dashboard.vercel.app',
    );
  });

  it('purges message bodies N days after CLOSED while retaining aggregate daily_stats', async () => {
    const store = new MemoryStore();
    const { conversation } = await store.findOrCreateConversation('anon-ret-1', {
      ciphertext: 'c',
      iv: 'i',
      authTag: 't',
      keyVersion: 1,
    });
    const oldClosed = new Date(Date.now() - 35 * 24 * 60 * 60 * 1000).toISOString();
    await store.updateConversation(conversation.id, { status: 'CLOSED', closed_at: oldClosed });
    await store.insertMessage({
      conversation_id: conversation.id,
      direction: 'in',
      sender_type: 'user',
      body: 'Sensitive message body to be purged after 30 days',
    });

    expect(store.messages).toHaveLength(1);
    const purgedCount = await store.purgeExpiredMessages(30);
    expect(purgedCount).toBe(1);
    expect(store.messages).toHaveLength(0);
    // Aggregate daily_stats remain intact
    expect(store.dailyStats.size).toBeGreaterThan(0);
  });
});
