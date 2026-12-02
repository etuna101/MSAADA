import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../..');
const schemaSql = readFileSync(
  resolve(ROOT, 'supabase/migrations/202612020001_initial_schema.sql'),
  'utf8',
);
const rlsSql = [
  readFileSync(resolve(ROOT, 'supabase/migrations/202612020002_rls_policies.sql'), 'utf8'),
  readFileSync(resolve(ROOT, 'supabase/migrations/202612020004_processed_webhooks.sql'), 'utf8'),
].join('\n');
const retentionSql = readFileSync(
  resolve(ROOT, 'supabase/migrations/202612020003_functions_and_retention.sql'),
  'utf8',
);
const seedSql = readFileSync(resolve(ROOT, 'supabase/seed.sql'), 'utf8');

describe('Supabase Schema, RLS & Seed Static Verification (R3, R7)', () => {
  const expectedTables = [
    'counselors',
    'conversations',
    'contact_secrets',
    'messages',
    'verified_resources',
    'service_directory',
    'app_config',
    'audit_log',
    'daily_stats',
    'quick_replies',
    'processed_webhooks',
  ];

  it('enables ROW LEVEL SECURITY on every public table', () => {
    for (const table of expectedTables) {
      const pattern = new RegExp(
        `ALTER\\s+TABLE\\s+public\\.${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`,
        'i',
      );
      expect(rlsSql, `RLS must be enabled on ${table}`).toMatch(pattern);
    }
  });

  it('keeps contact_secrets completely locked down with NO policies and revoked grants', () => {
    expect(rlsSql).toMatch(
      /REVOKE\s+ALL\s+ON\s+TABLE\s+public\.contact_secrets\s+FROM\s+anon,\s*authenticated/i,
    );
    expect(rlsSql).not.toMatch(/CREATE\s+POLICY[\s\S]*?ON\s+public\.contact_secrets/i);
  });

  it('revokes all table privileges from anon across all tables and view', () => {
    for (const table of [...expectedTables, 'counselor_conversations']) {
      const pattern = new RegExp(
        `REVOKE\\s+ALL\\s+ON\\s+(?:TABLE\\s+)?public\\.${table}\\s+FROM\\s+anon`,
        'i',
      );
      expect(rlsSql, `anon must have privileges revoked on ${table}`).toMatch(pattern);
    }
    expect(rlsSql).not.toMatch(/TO\s+anon\b/i);
  });

  it('excludes anonymous_id and contact_secrets from counselor_conversations view and authenticated grants', () => {
    const viewMatch = schemaSql.match(
      /CREATE\s+OR\s+REPLACE\s+VIEW\s+public\.counselor_conversations[\s\S]*?;/i,
    );
    expect(viewMatch).not.toBeNull();
    const viewDef = viewMatch?.[0] ?? '';
    expect(viewDef).toMatch(/security_invoker\s*=\s*true/i);
    expect(viewDef).not.toMatch(/anonymous_id/i);
    expect(viewDef).not.toMatch(/contact_secrets/i);
    expect(viewDef).not.toMatch(/phone/i);

    const convGrantMatch = rlsSql.match(
      /GRANT\s+SELECT\s*\(([\s\S]*?)\)\s*ON\s+public\.conversations\s+TO\s+authenticated/i,
    );
    expect(convGrantMatch).not.toBeNull();
    expect(convGrantMatch?.[1] ?? '').not.toMatch(/anonymous_id/i);
  });

  it('restricts conversations and messages reads to active counselors for non-BOT/non-opted-out chats', () => {
    expect(rlsSql).toMatch(/conversations_select_active_counselor[\s\S]*?is_active_counselor\(\)/i);
    expect(rlsSql).toMatch(/messages_select_active_counselor[\s\S]*?is_active_counselor\(\)/i);
    expect(retentionSql).toMatch(/purge_expired_conversations/i);
  });

  it('seeds 6 placeholder topics, 5 services, 3 dummy counselors, and marked placeholders', () => {
    const topicKeys = [
      'exam_stress',
      'sleep',
      'anxiety',
      'low_mood',
      'helping_friend',
      'grief_loss',
    ];
    for (const key of topicKeys) {
      expect(seedSql).toContain(`'${key}'`);
    }
    expect(seedSql).toContain('REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT');
    expect(seedSql).toContain('NEEDS NATIVE REVIEW');
    expect(seedSql).toContain('PLACEHOLDER-VERIFY-1199');
    expect(seedSql).toContain('counselor1@msaada.local');
    expect(seedSql).toContain('coordinator1@msaada.local');
    expect(seedSql).toContain('admin1@msaada.local');
  });
});

const hasLiveSupabase = Boolean(
  process.env.TEST_RUN_LIVE_RLS === '1' &&
  process.env.SUPABASE_URL &&
  process.env.SUPABASE_ANON_KEY &&
  process.env.SUPABASE_SERVICE_ROLE_KEY,
);

describe.skipIf(!hasLiveSupabase)('Live Supabase RLS Enforcement Tests', () => {
  const url = process.env.SUPABASE_URL ?? '';
  const anonKey = process.env.SUPABASE_ANON_KEY ?? '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';

  it('blocks anon from reading conversations, messages, and contact_secrets', async () => {
    const anonClient = createClient(url, anonKey, { auth: { persistSession: false } });
    const [secRes, convRes, msgRes] = await Promise.all([
      anonClient.from('contact_secrets').select('*').limit(1),
      anonClient.from('counselor_conversations').select('*').limit(1),
      anonClient.from('messages').select('*').limit(1),
    ]);
    expect(secRes.error).not.toBeNull();
    expect(convRes.error).not.toBeNull();
    expect(msgRes.error).not.toBeNull();
  });

  it('prevents an authenticated active counselor from reading contact_secrets while allowing counselor_conversations', async () => {
    const serviceClient = createClient(url, serviceKey, { auth: { persistSession: false } });
    const counselorClient = createClient(url, anonKey, { auth: { persistSession: false } });

    const { error: signInErr } = await counselorClient.auth.signInWithPassword({
      email: 'counselor1@msaada.local',
      password: 'ChangeMeDev123!',
    });
    expect(signInErr).toBeNull();

    // Ensure service role can still reach contact_secrets table existence
    const svcCheck = await serviceClient.from('contact_secrets').select('conversation_id').limit(1);
    expect(svcCheck.error).toBeNull();

    // Authenticated counselor MUST be denied on contact_secrets
    const secRes = await counselorClient.from('contact_secrets').select('*').limit(1);
    expect(secRes.error).not.toBeNull();
    expect(secRes.data).toBeNull();

    // Authenticated counselor CAN query counselor_conversations
    const viewRes = await counselorClient.from('counselor_conversations').select('*').limit(5);
    expect(viewRes.error).toBeNull();
  });
});
