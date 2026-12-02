import { describe, expect, it } from 'vitest';
import express from 'express';
import { createHealthRouter } from './index.js';
import { invokeApp } from './test-utils/invoke-app.js';

describe('webhook health endpoint', () => {
  it('returns 200 ok', async () => {
    const app = express();
    app.use(createHealthRouter());
    const res = await invokeApp(app, { method: 'GET', url: '/health' });
    expect(res.status).toBe(200);
    expect(res.json()).toEqual({ status: 'ok', service: 'msaada-webhook' });
  });
});
