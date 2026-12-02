import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  BotState,
  ConversationStatus,
  CounselorRow,
  LanguageCode,
  MessageDirection,
  MessageRow,
  SenderType,
  ServiceDirectoryRow,
  ServiceHoursConfig,
  VerifiedResourceRow,
} from '@msaada/shared';
import { generateSessionCode, type EncryptedSecret } from './crypto.js';

export interface StoredConversation {
  id: string;
  anonymous_id: string;
  session_code: string;
  status: ConversationStatus;
  bot_state: BotState;
  language: LanguageCode;
  risk_flag: boolean;
  assigned_counselor: string | null;
  handoff_requested_at: string | null;
  claimed_at: string | null;
  last_user_message_at: string | null;
  closed_at: string | null;
  retention_purged_at: string | null;
  created_at: string;
}

export interface RuntimeConfig {
  nationalHelpline: string;
  serviceHours: ServiceHoursConfig;
  extraRiskKeywords: string[];
  retentionDays: number;
}

export interface UpsertConversationResult {
  conversation: StoredConversation;
  isNew: boolean;
}

export interface MsaadaStore {
  markWebhookProcessed(waMessageId: string): Promise<boolean>;
  findOrCreateConversation(
    anonymousId: string,
    secret: EncryptedSecret,
  ): Promise<UpsertConversationResult>;
  getConversationById(id: string): Promise<StoredConversation | null>;
  updateConversation(
    id: string,
    patch: Partial<
      Pick<
        StoredConversation,
        | 'status'
        | 'bot_state'
        | 'language'
        | 'risk_flag'
        | 'assigned_counselor'
        | 'handoff_requested_at'
        | 'claimed_at'
        | 'last_user_message_at'
        | 'closed_at'
      >
    >,
  ): Promise<StoredConversation>;
  getContactSecret(conversationId: string): Promise<EncryptedSecret | null>;
  deleteContactSecretAndOptOut(conversationId: string): Promise<void>;
  insertMessage(input: {
    conversation_id: string;
    direction: MessageDirection;
    sender_type: SenderType;
    body: string;
    is_private_note?: boolean;
    wa_message_id?: string | null;
  }): Promise<MessageRow>;
  getActiveResources(): Promise<VerifiedResourceRow[]>;
  getResourceByTopicKey(topicKey: string): Promise<VerifiedResourceRow | null>;
  getActiveServices(): Promise<ServiceDirectoryRow[]>;
  getRuntimeConfig(): Promise<RuntimeConfig>;
  getActiveCounselor(userId: string): Promise<CounselorRow | null>;
  writeAuditLog(input: {
    actor: string;
    action: string;
    target: string;
    metadata?: Record<string, unknown>;
  }): Promise<void>;
  incrementDailyStat(input: {
    date: string;
    newUsersDelta?: number;
    topicKeyViewed?: string;
    referralRequestsDelta?: number;
    referralCompletedDelta?: number;
  }): Promise<void>;
  purgeExpiredMessages(retentionDaysOverride?: number): Promise<number>;
}

interface ContactSecretRow {
  phone_ciphertext: string;
  iv: string;
  auth_tag: string;
  key_version: number;
}

interface AppConfigRow {
  key: string;
  value: Record<string, unknown>;
}

const DEFAULT_SERVICE_HOURS: ServiceHoursConfig = {
  timezone: 'Africa/Nairobi',
  days: [1, 2, 3, 4, 5],
  openHour: 8,
  openMinute: 0,
  closeHour: 20,
  closeMinute: 0,
  displayLabel: 'Mon to Fri, 8am to 8pm',
};

const DEFAULT_BOT_STATE: BotState = {
  menu: 'WELCOME',
  unknownAttempts: 0,
};

export class SupabaseStore implements MsaadaStore {
  constructor(
    private readonly client: SupabaseClient,
    private readonly fallbackHelpline: string,
    private readonly defaultRetentionDays: number,
  ) {}

  async markWebhookProcessed(waMessageId: string): Promise<boolean> {
    const { error } = await this.client
      .from('processed_webhooks')
      .insert({ wa_message_id: waMessageId });

    if (!error) return true;
    if (error.code === '23505') return false;
    throw new Error(`Failed to record processed webhook: ${error.message}`);
  }

  async findOrCreateConversation(
    anonymousId: string,
    secret: EncryptedSecret,
  ): Promise<UpsertConversationResult> {
    const existingRes = await this.client
      .from('conversations')
      .select('*')
      .eq('anonymous_id', anonymousId)
      .returns<StoredConversation[]>()
      .maybeSingle();

    if (existingRes.error) {
      throw new Error(`Failed to query conversation: ${existingRes.error.message}`);
    }

    if (existingRes.data) {
      const conv = existingRes.data;
      if (conv.status === 'OPTED_OUT') {
        await this.upsertSecret(conv.id, secret);
        const reset = await this.updateConversation(conv.id, {
          status: 'BOT',
          bot_state: { ...DEFAULT_BOT_STATE },
          risk_flag: false,
          assigned_counselor: null,
          handoff_requested_at: null,
          claimed_at: null,
          closed_at: null,
        });
        return { conversation: reset, isNew: true };
      }

      await this.upsertSecret(conv.id, secret);
      return { conversation: conv, isNew: false };
    }

    for (let attempt = 0; attempt < 6; attempt++) {
      const sessionCode = generateSessionCode();
      const createdRes = await this.client
        .from('conversations')
        .insert({
          anonymous_id: anonymousId,
          session_code: sessionCode,
          status: 'BOT',
          bot_state: { ...DEFAULT_BOT_STATE },
          language: 'en',
        })
        .select('*')
        .returns<StoredConversation[]>()
        .single();

      if (!createdRes.error && createdRes.data) {
        const conv = createdRes.data;
        await this.upsertSecret(conv.id, secret);
        await this.incrementDailyStat({
          date: new Date().toISOString().slice(0, 10),
          newUsersDelta: 1,
        });
        return { conversation: conv, isNew: true };
      }

      if (createdRes.error?.code === '23505') {
        continue;
      }
      throw new Error(`Failed to create conversation: ${createdRes.error?.message ?? 'unknown'}`);
    }

    throw new Error('Exhausted session_code retries creating conversation');
  }

  private async upsertSecret(conversationId: string, secret: EncryptedSecret): Promise<void> {
    const { error } = await this.client.from('contact_secrets').upsert(
      {
        conversation_id: conversationId,
        phone_ciphertext: secret.ciphertext,
        iv: secret.iv,
        auth_tag: secret.authTag,
        key_version: secret.keyVersion,
      },
      { onConflict: 'conversation_id' },
    );
    if (error) {
      throw new Error(`Failed to persist contact_secrets: ${error.message}`);
    }
  }

  async getConversationById(id: string): Promise<StoredConversation | null> {
    const res = await this.client
      .from('conversations')
      .select('*')
      .eq('id', id)
      .returns<StoredConversation[]>()
      .maybeSingle();

    if (res.error) throw new Error(`Failed to fetch conversation: ${res.error.message}`);
    return res.data ?? null;
  }

  async updateConversation(
    id: string,
    patch: Partial<StoredConversation>,
  ): Promise<StoredConversation> {
    const res = await this.client
      .from('conversations')
      .update(patch)
      .eq('id', id)
      .select('*')
      .returns<StoredConversation[]>()
      .single();

    if (res.error || !res.data) {
      throw new Error(`Failed to update conversation: ${res.error?.message ?? 'not found'}`);
    }
    return res.data;
  }

  async getContactSecret(conversationId: string): Promise<EncryptedSecret | null> {
    const res = await this.client
      .from('contact_secrets')
      .select('phone_ciphertext, iv, auth_tag, key_version')
      .eq('conversation_id', conversationId)
      .returns<ContactSecretRow[]>()
      .maybeSingle();

    if (res.error) throw new Error(`Failed to load contact secret: ${res.error.message}`);
    if (!res.data) return null;

    return {
      ciphertext: res.data.phone_ciphertext,
      iv: res.data.iv,
      authTag: res.data.auth_tag,
      keyVersion: res.data.key_version,
    };
  }

  async deleteContactSecretAndOptOut(conversationId: string): Promise<void> {
    const { error: delError } = await this.client
      .from('contact_secrets')
      .delete()
      .eq('conversation_id', conversationId);
    if (delError) {
      throw new Error(`Failed to delete contact secret: ${delError.message}`);
    }

    await this.updateConversation(conversationId, {
      status: 'OPTED_OUT',
      bot_state: { ...DEFAULT_BOT_STATE },
      assigned_counselor: null,
    });

    await this.writeAuditLog({
      actor: 'user:whatsapp',
      action: 'USER_OPT_OUT_STOP',
      target: conversationId,
    });
  }

  async insertMessage(input: {
    conversation_id: string;
    direction: MessageDirection;
    sender_type: SenderType;
    body: string;
    is_private_note?: boolean;
    wa_message_id?: string | null;
  }): Promise<MessageRow> {
    const res = await this.client
      .from('messages')
      .insert({
        conversation_id: input.conversation_id,
        direction: input.direction,
        sender_type: input.sender_type,
        body: input.body,
        is_private_note: input.is_private_note ?? false,
        wa_message_id: input.wa_message_id ?? null,
      })
      .select('*')
      .returns<MessageRow[]>()
      .single();

    if (res.error || !res.data) {
      throw new Error(`Failed to insert message: ${res.error?.message ?? 'unknown'}`);
    }
    return res.data;
  }

  async getActiveResources(): Promise<VerifiedResourceRow[]> {
    const res = await this.client
      .from('verified_resources')
      .select('*')
      .eq('active', true)
      .order('sort_order', { ascending: true })
      .returns<VerifiedResourceRow[]>();
    if (res.error) throw new Error(`Failed to fetch resources: ${res.error.message}`);
    return res.data ?? [];
  }

  async getResourceByTopicKey(topicKey: string): Promise<VerifiedResourceRow | null> {
    const res = await this.client
      .from('verified_resources')
      .select('*')
      .eq('topic_key', topicKey)
      .eq('active', true)
      .returns<VerifiedResourceRow[]>()
      .maybeSingle();
    if (res.error) throw new Error(`Failed to fetch resource: ${res.error.message}`);
    return res.data ?? null;
  }

  async getActiveServices(): Promise<ServiceDirectoryRow[]> {
    const res = await this.client
      .from('service_directory')
      .select('*')
      .eq('active', true)
      .order('sort_order', { ascending: true })
      .returns<ServiceDirectoryRow[]>();
    if (res.error) throw new Error(`Failed to fetch services: ${res.error.message}`);
    return res.data ?? [];
  }

  async getRuntimeConfig(): Promise<RuntimeConfig> {
    const res = await this.client.from('app_config').select('key, value').returns<AppConfigRow[]>();
    if (res.error) {
      return {
        nationalHelpline: this.fallbackHelpline,
        serviceHours: DEFAULT_SERVICE_HOURS,
        extraRiskKeywords: [],
        retentionDays: this.defaultRetentionDays,
      };
    }

    const map = new Map<string, Record<string, unknown>>();
    for (const row of res.data ?? []) {
      map.set(row.key, row.value);
    }

    const helplineVal = map.get('national_helpline');
    const hoursVal = map.get('service_hours');
    const riskVal = map.get('risk_keywords');
    const retentionVal = map.get('retention_days');

    const extraKeywords: string[] = Array.isArray(riskVal?.extraKeywords)
      ? riskVal.extraKeywords.filter((x): x is string => typeof x === 'string')
      : [];

    const serviceHours: ServiceHoursConfig = hoursVal
      ? {
          timezone:
            typeof hoursVal.timezone === 'string'
              ? hoursVal.timezone
              : DEFAULT_SERVICE_HOURS.timezone,
          days: Array.isArray(hoursVal.days)
            ? hoursVal.days.filter((d): d is number => typeof d === 'number')
            : DEFAULT_SERVICE_HOURS.days,
          openHour:
            typeof hoursVal.openHour === 'number'
              ? hoursVal.openHour
              : DEFAULT_SERVICE_HOURS.openHour,
          openMinute:
            typeof hoursVal.openMinute === 'number'
              ? hoursVal.openMinute
              : DEFAULT_SERVICE_HOURS.openMinute,
          closeHour:
            typeof hoursVal.closeHour === 'number'
              ? hoursVal.closeHour
              : DEFAULT_SERVICE_HOURS.closeHour,
          closeMinute:
            typeof hoursVal.closeMinute === 'number'
              ? hoursVal.closeMinute
              : DEFAULT_SERVICE_HOURS.closeMinute,
          displayLabel:
            typeof hoursVal.displayLabel === 'string'
              ? hoursVal.displayLabel
              : DEFAULT_SERVICE_HOURS.displayLabel,
        }
      : DEFAULT_SERVICE_HOURS;

    return {
      nationalHelpline:
        typeof helplineVal?.number === 'string' && helplineVal.number.trim()
          ? helplineVal.number.trim()
          : this.fallbackHelpline,
      serviceHours,
      extraRiskKeywords: extraKeywords,
      retentionDays:
        typeof retentionVal?.days === 'number' && retentionVal.days >= 1
          ? retentionVal.days
          : this.defaultRetentionDays,
    };
  }

  async getActiveCounselor(userId: string): Promise<CounselorRow | null> {
    const res = await this.client
      .from('counselors')
      .select('*')
      .eq('user_id', userId)
      .eq('active', true)
      .returns<CounselorRow[]>()
      .maybeSingle();

    if (res.error) throw new Error(`Failed to verify counselor: ${res.error.message}`);
    return res.data ?? null;
  }

  async writeAuditLog(input: {
    actor: string;
    action: string;
    target: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    const { error } = await this.client.from('audit_log').insert({
      actor: input.actor,
      action: input.action,
      target: input.target,
      metadata: input.metadata ?? {},
    });
    if (error) {
      throw new Error(`Failed to write audit log: ${error.message}`);
    }
  }

  async incrementDailyStat(input: {
    date: string;
    newUsersDelta?: number;
    topicKeyViewed?: string;
    referralRequestsDelta?: number;
    referralCompletedDelta?: number;
  }): Promise<void> {
    const { error } = await this.client.rpc('increment_daily_stat', {
      stat_date: input.date,
      new_users_delta: input.newUsersDelta ?? 0,
      topic_key_viewed: input.topicKeyViewed ?? null,
      referral_requests_delta: input.referralRequestsDelta ?? 0,
      referral_completed_delta: input.referralCompletedDelta ?? 0,
    });
    if (error) {
      throw new Error(`Failed to update daily_stats: ${error.message}`);
    }
  }

  async purgeExpiredMessages(retentionDaysOverride?: number): Promise<number> {
    const res = await this.client.rpc('purge_expired_conversations', {
      retention_days_override: retentionDaysOverride ?? null,
    });
    if (res.error) {
      throw new Error(`Retention purge failed: ${res.error.message}`);
    }
    const purgedCount: unknown = res.data;
    return typeof purgedCount === 'number' ? purgedCount : 0;
  }
}

/**
 * In-memory MsaadaStore for unit and integration tests (mirrors Supabase schema behavior).
 */
export class MemoryStore implements MsaadaStore {
  public readonly processedWebhooks = new Set<string>();
  public readonly conversations = new Map<string, StoredConversation>();
  public readonly contactSecrets = new Map<string, EncryptedSecret>();
  public readonly messages: MessageRow[] = [];
  public readonly auditLogs: Array<{
    actor: string;
    action: string;
    target: string;
    metadata?: Record<string, unknown>;
  }> = [];
  public readonly dailyStats = new Map<
    string,
    { newUsers: number; infoViews: Record<string, number>; referralRequests: number }
  >();
  public readonly counselors = new Map<string, CounselorRow>();

  public runtimeConfig: RuntimeConfig = {
    nationalHelpline: 'PLACEHOLDER-VERIFY-1199',
    serviceHours: DEFAULT_SERVICE_HOURS,
    extraRiskKeywords: ['hopeless'],
    retentionDays: 30,
  };

  public resources: VerifiedResourceRow[] = [
    {
      id: crypto.randomUUID(),
      topic_key: 'exam_stress',
      title: 'Exam stress',
      body_en:
        'REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. Feeling pressure before CATs or exams is common. Break revision into 40-minute blocks with short breaks.',
      body_sw: '[NEEDS NATIVE REVIEW] Pumzika kwa dakika 10 baada ya dakika 40 za kusoma.',
      source_name: 'DeKUT Counselling Unit',
      reviewed_by: 'Pending Review',
      last_verified_at: '2026-11-15T00:00:00.000Z',
      active: true,
      sort_order: 1,
    },
    {
      id: crypto.randomUUID(),
      topic_key: 'sleep',
      title: 'Sleep',
      body_en:
        'REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. Keep a steady wake time and dim screens 30 minutes before bed.',
      body_sw: '[NEEDS NATIVE REVIEW] Punguza mwanga wa simu kabla ya kulala.',
      source_name: 'DeKUT Counselling Unit',
      reviewed_by: 'Pending Review',
      last_verified_at: '2026-11-10T00:00:00.000Z',
      active: true,
      sort_order: 2,
    },
    {
      id: crypto.randomUUID(),
      topic_key: 'anxiety',
      title: 'Anxiety',
      body_en:
        'REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. Try slow 4-4-6 breathing and notice five things you can see.',
      body_sw: '[NEEDS NATIVE REVIEW] Vuta pumzi polepole kwa sekunde 4.',
      source_name: 'DeKUT Counselling Unit',
      reviewed_by: 'Pending Review',
      last_verified_at: '2026-11-01T00:00:00.000Z',
      active: true,
      sort_order: 3,
    },
    {
      id: crypto.randomUUID(),
      topic_key: 'low_mood',
      title: 'Low mood',
      body_en:
        'REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. Small steps help—step outside for 10 minutes or text a trusted friend.',
      body_sw: '[NEEDS NATIVE REVIEW] Toka nje kwa dakika 10 au zungumza na rafiki.',
      source_name: 'DeKUT Counselling Unit',
      reviewed_by: 'Pending Review',
      last_verified_at: '2026-10-20T00:00:00.000Z',
      active: true,
      sort_order: 4,
    },
    {
      id: crypto.randomUUID(),
      topic_key: 'helping_friend',
      title: 'Helping a friend',
      body_en:
        'REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. Listen without judging and offer to help them reach MSaada or campus counselling.',
      body_sw: '[NEEDS NATIVE REVIEW] Msikilize rafiki bila kumhukumu.',
      source_name: 'DeKUT Counselling Unit',
      reviewed_by: 'Pending Review',
      last_verified_at: '2026-11-18T00:00:00.000Z',
      active: true,
      sort_order: 5,
    },
    {
      id: crypto.randomUUID(),
      topic_key: 'grief_loss',
      title: 'Grief and loss',
      body_en:
        'REPLACE WITH COUNSELLING-UNIT-REVIEWED CONTENT. Grief comes in waves. Rest when needed and speak with a counsellor when ready.',
      body_sw: '[NEEDS NATIVE REVIEW] Jipe ruhusa ya kupumzika na kuongea na mshauri.',
      source_name: 'DeKUT Counselling Unit',
      reviewed_by: 'Pending Review',
      last_verified_at: '2026-08-01T00:00:00.000Z',
      active: true,
      sort_order: 6,
    },
  ];

  public services: ServiceDirectoryRow[] = [
    {
      id: crypto.randomUUID(),
      name: 'DeKUT Campus Counselling Unit (PLACEHOLDER)',
      type: 'Campus Counselling',
      phone: '+254700000001 (VERIFY)',
      hours: 'Mon-Fri 8:00am - 5:00pm',
      location: 'Student Welfare Block, DeKUT, Nyeri',
      last_verified_at: '2026-11-20T00:00:00.000Z',
      active: true,
      sort_order: 1,
    },
    {
      id: crypto.randomUUID(),
      name: 'Kenya Red Cross Tele-Counselling (PLACEHOLDER)',
      type: 'National Helpline',
      phone: '1199 (VERIFY)',
      hours: '24 hours, 7 days',
      location: 'Toll-free nationwide',
      last_verified_at: '2026-11-15T00:00:00.000Z',
      active: true,
      sort_order: 2,
    },
  ];

  markWebhookProcessed(waMessageId: string): Promise<boolean> {
    if (this.processedWebhooks.has(waMessageId)) return Promise.resolve(false);
    this.processedWebhooks.add(waMessageId);
    return Promise.resolve(true);
  }

  async findOrCreateConversation(
    anonymousId: string,
    secret: EncryptedSecret,
  ): Promise<UpsertConversationResult> {
    for (const conv of this.conversations.values()) {
      if (conv.anonymous_id === anonymousId) {
        if (conv.status === 'OPTED_OUT') {
          this.contactSecrets.set(conv.id, secret);
          const reset = await this.updateConversation(conv.id, {
            status: 'BOT',
            bot_state: { ...DEFAULT_BOT_STATE },
            risk_flag: false,
            assigned_counselor: null,
            handoff_requested_at: null,
            claimed_at: null,
            closed_at: null,
          });
          return { conversation: reset, isNew: true };
        }
        this.contactSecrets.set(conv.id, secret);
        return { conversation: conv, isNew: false };
      }
    }

    const id = crypto.randomUUID();
    const conv: StoredConversation = {
      id,
      anonymous_id: anonymousId,
      session_code: generateSessionCode(),
      status: 'BOT',
      bot_state: { ...DEFAULT_BOT_STATE },
      language: 'en',
      risk_flag: false,
      assigned_counselor: null,
      handoff_requested_at: null,
      claimed_at: null,
      last_user_message_at: null,
      closed_at: null,
      retention_purged_at: null,
      created_at: new Date().toISOString(),
    };
    this.conversations.set(id, conv);
    this.contactSecrets.set(id, secret);
    await this.incrementDailyStat({
      date: new Date().toISOString().slice(0, 10),
      newUsersDelta: 1,
    });
    return { conversation: conv, isNew: true };
  }

  getConversationById(id: string): Promise<StoredConversation | null> {
    return Promise.resolve(this.conversations.get(id) ?? null);
  }

  updateConversation(id: string, patch: Partial<StoredConversation>): Promise<StoredConversation> {
    const existing = this.conversations.get(id);
    if (!existing) return Promise.reject(new Error('Conversation not found'));
    const updated: StoredConversation = { ...existing, ...patch };
    this.conversations.set(id, updated);
    return Promise.resolve(updated);
  }

  getContactSecret(conversationId: string): Promise<EncryptedSecret | null> {
    return Promise.resolve(this.contactSecrets.get(conversationId) ?? null);
  }

  async deleteContactSecretAndOptOut(conversationId: string): Promise<void> {
    this.contactSecrets.delete(conversationId);
    await this.updateConversation(conversationId, {
      status: 'OPTED_OUT',
      bot_state: { ...DEFAULT_BOT_STATE },
      assigned_counselor: null,
    });
    await this.writeAuditLog({
      actor: 'user:whatsapp',
      action: 'USER_OPT_OUT_STOP',
      target: conversationId,
    });
  }

  insertMessage(input: {
    conversation_id: string;
    direction: MessageDirection;
    sender_type: SenderType;
    body: string;
    is_private_note?: boolean;
    wa_message_id?: string | null;
  }): Promise<MessageRow> {
    const msg: MessageRow = {
      id: crypto.randomUUID(),
      conversation_id: input.conversation_id,
      direction: input.direction,
      sender_type: input.sender_type,
      body: input.body,
      is_private_note: input.is_private_note ?? false,
      wa_message_id: input.wa_message_id ?? null,
      created_at: new Date().toISOString(),
    };
    this.messages.push(msg);
    return Promise.resolve(msg);
  }

  getActiveResources(): Promise<VerifiedResourceRow[]> {
    return Promise.resolve(
      this.resources.filter((r) => r.active).sort((a, b) => a.sort_order - b.sort_order),
    );
  }

  getResourceByTopicKey(topicKey: string): Promise<VerifiedResourceRow | null> {
    return Promise.resolve(
      this.resources.find((r) => r.topic_key === topicKey && r.active) ?? null,
    );
  }

  getActiveServices(): Promise<ServiceDirectoryRow[]> {
    return Promise.resolve(
      this.services.filter((s) => s.active).sort((a, b) => a.sort_order - b.sort_order),
    );
  }

  getRuntimeConfig(): Promise<RuntimeConfig> {
    return Promise.resolve(this.runtimeConfig);
  }

  getActiveCounselor(userId: string): Promise<CounselorRow | null> {
    const c = this.counselors.get(userId);
    return Promise.resolve(c && c.active ? c : null);
  }

  writeAuditLog(input: {
    actor: string;
    action: string;
    target: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    this.auditLogs.push(input);
    return Promise.resolve();
  }

  incrementDailyStat(input: {
    date: string;
    newUsersDelta?: number;
    topicKeyViewed?: string;
    referralRequestsDelta?: number;
  }): Promise<void> {
    const cur = this.dailyStats.get(input.date) ?? {
      newUsers: 0,
      infoViews: {},
      referralRequests: 0,
    };
    cur.newUsers += input.newUsersDelta ?? 0;
    cur.referralRequests += input.referralRequestsDelta ?? 0;
    if (input.topicKeyViewed) {
      cur.infoViews[input.topicKeyViewed] = (cur.infoViews[input.topicKeyViewed] ?? 0) + 1;
    }
    this.dailyStats.set(input.date, cur);
    return Promise.resolve();
  }

  purgeExpiredMessages(retentionDaysOverride?: number): Promise<number> {
    const days = retentionDaysOverride ?? this.runtimeConfig.retentionDays;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    let purged = 0;

    for (const conv of this.conversations.values()) {
      if (
        conv.status === 'CLOSED' &&
        conv.closed_at &&
        new Date(conv.closed_at).getTime() < cutoff &&
        !conv.retention_purged_at
      ) {
        for (let i = this.messages.length - 1; i >= 0; i--) {
          if (this.messages[i]?.conversation_id === conv.id) {
            this.messages.splice(i, 1);
          }
        }
        conv.retention_purged_at = new Date().toISOString();
        purged++;
      }
    }
    return Promise.resolve(purged);
  }
}
