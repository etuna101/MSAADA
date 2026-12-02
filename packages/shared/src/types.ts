export type ConversationStatus = 'BOT' | 'WAITING_HUMAN' | 'HUMAN' | 'CLOSED' | 'OPTED_OUT';

export type LanguageCode = 'en' | 'sw';

export type MessageDirection = 'in' | 'out';

export type SenderType = 'user' | 'bot' | 'counselor' | 'system';

export type CounselorRole = 'counselor' | 'coordinator' | 'admin';

export type BotMenuState =
  | 'WELCOME'
  | 'MAIN_MENU'
  | 'INFO_TOPICS'
  | 'INFO_ARTICLE'
  | 'SERVICES_LIST'
  | 'HANDOFF_CONSENT'
  | 'HUMAN_END_CONFIRM';

export interface BotState {
  menu: BotMenuState;
  lastTopicKey?: string;
  lastTopicTitle?: string;
  unknownAttempts: number;
  consentedAt?: string;
}

export interface CounselorConversationRow {
  id: string;
  session_code: string;
  display_label: string;
  status: ConversationStatus;
  language: LanguageCode;
  risk_flag: boolean;
  assigned_counselor: string | null;
  assigned_counselor_name: string | null;
  topic_key: string | null;
  topic_title: string | null;
  handoff_requested_at: string | null;
  claimed_at: string | null;
  last_user_message_at: string | null;
  closed_at: string | null;
  created_at: string;
  unread_count?: number;
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  direction: MessageDirection;
  sender_type: SenderType;
  body: string;
  is_private_note: boolean;
  wa_message_id: string | null;
  created_at: string;
}

export interface VerifiedResourceRow {
  id: string;
  topic_key: string;
  title: string;
  body_en: string;
  body_sw: string;
  source_name: string;
  reviewed_by: string;
  last_verified_at: string;
  active: boolean;
  sort_order: number;
}

export interface ServiceDirectoryRow {
  id: string;
  name: string;
  type: string;
  phone: string;
  hours: string;
  location: string;
  last_verified_at: string;
  active: boolean;
  sort_order: number;
}

export interface CounselorRow {
  user_id: string;
  display_name: string;
  role: CounselorRole;
  active: boolean;
  created_at?: string;
}

export interface ServiceHoursConfig {
  timezone: string;
  days: number[]; // 1 = Monday ... 7 = Sunday (ISO weekday)
  openHour: number; // 0-23
  openMinute: number;
  closeHour: number; // 0-23
  closeMinute: number;
  displayLabel: string;
}

export interface DailyStatsRow {
  date: string;
  new_users: number;
  info_views: Record<string, number>;
  referral_requests: number;
  referral_completed: number;
  median_first_response_seconds: number | null;
  median_counselor_response_seconds: number | null;
}

export interface AuditLogRow {
  id: string;
  actor: string;
  action: string;
  target: string;
  metadata?: Record<string, unknown>;
  at: string;
}
