import {
  BUTTON_IDS,
  detectRiskKeywords,
  formatLastVerifiedDate,
  formatVerifiedResourceReply,
  getMessages,
  type BotMenuState,
  type LanguageCode,
  type WhatsAppInboundMessage,
} from '@msaada/shared';
import { logger, maskId } from '../lib/logger.js';
import { checkServiceHours } from '../lib/service-hours.js';
import type { MsaadaStore, RuntimeConfig, StoredConversation } from '../lib/store.js';
import type { WhatsAppClient } from '../lib/whatsapp.js';

export interface ParsedInbound {
  rawText: string;
  normalizedText: string;
  interactiveId: string | null;
}

export function extractInboundInput(msg: WhatsAppInboundMessage): ParsedInbound {
  let rawText = '';
  let interactiveId: string | null = null;

  if (msg.interactive?.type === 'button_reply' && msg.interactive.button_reply) {
    interactiveId = msg.interactive.button_reply.id;
    rawText = msg.interactive.button_reply.title;
  } else if (msg.interactive?.type === 'list_reply' && msg.interactive.list_reply) {
    interactiveId = msg.interactive.list_reply.id;
    rawText = msg.interactive.list_reply.title;
  } else if (msg.button) {
    interactiveId = msg.button.payload;
    rawText = msg.button.text;
  } else if (msg.text?.body) {
    rawText = msg.text.body;
  }

  return {
    rawText: rawText.trim(),
    normalizedText: rawText.trim().toLowerCase(),
    interactiveId,
  };
}

const KEYWORD_TOPIC_MAP: Array<{ pattern: RegExp; topicKey: string }> = [
  { pattern: /\b(exam|exams|stress|cat|cats|revision|deadline)\b/i, topicKey: 'exam_stress' },
  { pattern: /\b(sleep|insomnia|tired|night|rest)\b/i, topicKey: 'sleep' },
  { pattern: /\b(anxiety|anxious|panic|worry|worried)\b/i, topicKey: 'anxiety' },
  { pattern: /\b(mood|sad|depressed|lonely|low)\b/i, topicKey: 'low_mood' },
  { pattern: /\b(friend|friends|roommate|mate)\b/i, topicKey: 'helping_friend' },
  { pattern: /\b(grief|loss|bereavement|died|mourning)\b/i, topicKey: 'grief_loss' },
];

export function matchTopicKeyword(text: string): string | null {
  for (const entry of KEYWORD_TOPIC_MAP) {
    if (entry.pattern.test(text)) {
      return entry.topicKey;
    }
  }
  return null;
}

export interface ProcessMessageContext {
  conversation: StoredConversation;
  isNew: boolean;
  phoneE164: string;
  inbound: WhatsAppInboundMessage;
  store: MsaadaStore;
  whatsapp: WhatsAppClient;
  now?: Date;
}

export async function processBotOrHumanMessage(ctx: ProcessMessageContext): Promise<void> {
  const { conversation, isNew, phoneE164, inbound, store, whatsapp } = ctx;
  const now = ctx.now ?? new Date();
  const nowIso = now.toISOString();
  const parsed = extractInboundInput(inbound);
  const config = await store.getRuntimeConfig();
  let lang: LanguageCode = conversation.language ?? 'en';

  // Always update last_user_message_at for the 24-hour WhatsApp rule
  await store.updateConversation(conversation.id, { last_user_message_at: nowIso });

  // 1. Immediate STOP / opt-out handling (highest priority in any state)
  if (
    parsed.interactiveId === BUTTON_IDS.CONSENT_STOP ||
    parsed.normalizedText === 'stop' ||
    parsed.normalizedText === 'simama'
  ) {
    await store.deleteContactSecretAndOptOut(conversation.id);
    await whatsapp.sendText(phoneE164, getMessages(lang).optedOutGoodbye);
    logger.info('user_opted_out', { conversationId: maskId(conversation.id) });
    return;
  }

  // 2. Language toggle keywords
  if (['kiswahili', 'swahili', 'sw'].includes(parsed.normalizedText)) {
    lang = 'sw';
    await store.updateConversation(conversation.id, { language: 'sw' });
  } else if (['english', 'en'].includes(parsed.normalizedText)) {
    lang = 'en';
    await store.updateConversation(conversation.id, { language: 'en' });
  }

  // 3. Risk escalation check (R9) on free text across BOT, WAITING_HUMAN, and HUMAN modes
  const riskCheck = detectRiskKeywords(parsed.rawText, config.extraRiskKeywords);
  if (riskCheck.isRisk) {
    await handleRiskEscalation({
      conversation,
      phoneE164,
      inbound,
      parsed,
      config,
      lang,
      nowIso,
      store,
      whatsapp,
    });
    return;
  }

  // 4. WAITING_HUMAN or HUMAN mode: route messages to dashboard, handle "0" / "MENU" safely
  if (conversation.status === 'WAITING_HUMAN' || conversation.status === 'HUMAN') {
    await handleHumanModeMessage({
      conversation,
      phoneE164,
      inbound,
      parsed,
      lang,
      config,
      now,
      store,
      whatsapp,
    });
    return;
  }

  // 5. CLOSED conversation receiving a new message -> reopen in BOT MAIN_MENU (unless new)
  let currentConv = conversation;
  if (conversation.status === 'CLOSED') {
    currentConv = await store.updateConversation(conversation.id, {
      status: 'BOT',
      bot_state: { menu: 'MAIN_MENU', unknownAttempts: 0, consentedAt: nowIso },
      assigned_counselor: null,
      closed_at: null,
    });
  }

  // 6. BOT Mode (DO NOT store free-text user messages!)
  await handleBotModeMessage({
    conversation: currentConv,
    isNew,
    phoneE164,
    parsed,
    lang,
    config,
    now,
    store,
    whatsapp,
  });
}

async function handleRiskEscalation(params: {
  conversation: StoredConversation;
  phoneE164: string;
  inbound: WhatsAppInboundMessage;
  parsed: ParsedInbound;
  config: RuntimeConfig;
  lang: LanguageCode;
  nowIso: string;
  store: MsaadaStore;
  whatsapp: WhatsAppClient;
}): Promise<void> {
  const { conversation, phoneE164, inbound, parsed, config, lang, nowIso, store, whatsapp } =
    params;
  const copy = getMessages(lang);
  const wasAlreadyInHumanFlow =
    conversation.status === 'WAITING_HUMAN' || conversation.status === 'HUMAN';

  const nextStatus = conversation.status === 'HUMAN' ? 'HUMAN' : 'WAITING_HUMAN';
  const handoffAt = conversation.handoff_requested_at ?? nowIso;

  await store.updateConversation(conversation.id, {
    status: nextStatus,
    risk_flag: true,
    handoff_requested_at: handoffAt,
    bot_state: {
      ...conversation.bot_state,
      menu: nextStatus === 'WAITING_HUMAN' ? 'HANDOFF_CONSENT' : conversation.bot_state.menu,
      unknownAttempts: 0,
    },
  });

  // In WAITING_HUMAN / HUMAN mode, preserve user message; in BOT mode, store only a redacted system notice
  if (wasAlreadyInHumanFlow) {
    await store.insertMessage({
      conversation_id: conversation.id,
      direction: 'in',
      sender_type: 'user',
      body: parsed.rawText,
      wa_message_id: inbound.id,
    });
  }

  await store.insertMessage({
    conversation_id: conversation.id,
    direction: 'out',
    sender_type: 'system',
    body: 'Priority alert: possible self-harm or crisis language detected. 15-minute response timer started.',
  });

  if (!wasAlreadyInHumanFlow) {
    await store.incrementDailyStat({
      date: nowIso.slice(0, 10),
      referralRequestsDelta: 1,
    });
  }

  await store.writeAuditLog({
    actor: 'system:risk_detector',
    action: 'RISK_ESCALATION_TRIGGERED',
    target: conversation.id,
    metadata: { session_code: conversation.session_code },
  });

  const helplineMsg = copy.riskEscalationReply(config.nationalHelpline);
  if (conversation.status === 'HUMAN') {
    await whatsapp.sendText(phoneE164, helplineMsg);
  } else {
    await whatsapp.sendReplyButtons(phoneE164, helplineMsg, [
      { id: BUTTON_IDS.HANDOFF_CONFIRM, title: copy.handoffButtons[0].title },
      { id: BUTTON_IDS.MAIN_MENU, title: copy.afterInfoButtons[2].title },
    ]);
  }

  logger.warn('risk_escalation_triggered', {
    conversationId: maskId(conversation.id),
    sessionCode: conversation.session_code,
  });
}

async function handleHumanModeMessage(params: {
  conversation: StoredConversation;
  phoneE164: string;
  inbound: WhatsAppInboundMessage;
  parsed: ParsedInbound;
  lang: LanguageCode;
  config: RuntimeConfig;
  now: Date;
  store: MsaadaStore;
  whatsapp: WhatsAppClient;
}): Promise<void> {
  const { conversation, phoneE164, inbound, parsed, lang, config, now, store, whatsapp } = params;
  const copy = getMessages(lang);

  // Confirming whether to end human chat and return to menu
  if (conversation.bot_state.menu === 'HUMAN_END_CONFIRM') {
    if (
      parsed.interactiveId === BUTTON_IDS.HUMAN_END_YES ||
      ['1', 'end', 'yes', 'maliza'].includes(parsed.normalizedText)
    ) {
      await store.updateConversation(conversation.id, {
        status: 'BOT',
        closed_at: now.toISOString(),
        assigned_counselor: null,
        bot_state: { menu: 'MAIN_MENU', unknownAttempts: 0 },
      });
      await store.insertMessage({
        conversation_id: conversation.id,
        direction: 'out',
        sender_type: 'system',
        body: 'User ended the counsellor chat and returned to the main menu.',
      });
      await whatsapp.sendText(phoneE164, copy.chatClosedByUser);
      await sendMainMenu(phoneE164, lang, whatsapp);
      return;
    }

    if (
      parsed.interactiveId === BUTTON_IDS.HUMAN_END_NO ||
      ['2', 'keep', 'no', 'hapana'].includes(parsed.normalizedText)
    ) {
      await store.updateConversation(conversation.id, {
        bot_state: { ...conversation.bot_state, menu: 'MAIN_MENU' },
      });
      await whatsapp.sendText(phoneE164, copy.humanChatKeptOpen);
      return;
    }
  }

  // Reply "0" or "MENU" asks first before closing active human chat
  if (parsed.normalizedText === '0' || parsed.normalizedText === 'menu') {
    await store.updateConversation(conversation.id, {
      bot_state: { ...conversation.bot_state, menu: 'HUMAN_END_CONFIRM' },
    });
    await whatsapp.sendReplyButtons(
      phoneE164,
      copy.humanEndConfirmPrompt,
      copy.humanEndConfirmButtons,
    );
    return;
  }

  // If user tapped "Yes, connect me" after risk escalation while already WAITING_HUMAN
  if (
    conversation.status === 'WAITING_HUMAN' &&
    (parsed.interactiveId === BUTTON_IDS.HANDOFF_CONFIRM ||
      ['yes', 'connect'].includes(parsed.normalizedText))
  ) {
    await sendHandoffConfirmationMessage(
      phoneE164,
      conversation.session_code,
      lang,
      config,
      now,
      whatsapp,
    );
    return;
  }

  if (conversation.status === 'WAITING_HUMAN' && parsed.interactiveId === BUTTON_IDS.MAIN_MENU) {
    await store.updateConversation(conversation.id, {
      bot_state: { ...conversation.bot_state, menu: 'HUMAN_END_CONFIRM' },
    });
    await whatsapp.sendReplyButtons(
      phoneE164,
      copy.humanEndConfirmPrompt,
      copy.humanEndConfirmButtons,
    );
    return;
  }

  // Persist inbound message for the counsellor inbox
  await store.insertMessage({
    conversation_id: conversation.id,
    direction: 'in',
    sender_type: 'user',
    body: parsed.rawText,
    wa_message_id: inbound.id,
  });

  if (conversation.status === 'WAITING_HUMAN') {
    await whatsapp.sendText(phoneE164, copy.alreadyInHumanQueue(conversation.session_code));
  }
}

async function handleBotModeMessage(params: {
  conversation: StoredConversation;
  isNew: boolean;
  phoneE164: string;
  parsed: ParsedInbound;
  lang: LanguageCode;
  config: RuntimeConfig;
  now: Date;
  store: MsaadaStore;
  whatsapp: WhatsAppClient;
}): Promise<void> {
  const { conversation, isNew, phoneE164, parsed, lang, config, now, store, whatsapp } = params;
  const copy = getMessages(lang);
  const currentMenu: BotMenuState = conversation.bot_state?.menu ?? 'WELCOME';

  // Brand-new conversation: send Welcome + privacy/consent notice (Message 1)
  if (isNew) {
    await store.updateConversation(conversation.id, {
      bot_state: { menu: 'WELCOME', unknownAttempts: 0 },
    });
    await whatsapp.sendReplyButtons(phoneE164, copy.welcome, copy.welcomeButtons);
    return;
  }

  // Welcome consent gate
  if (currentMenu === 'WELCOME' && !conversation.bot_state.consentedAt) {
    // Allow direct shortcut to info if user typed "info" / "information" (ensuring R5 <= 2 messages)
    if (['info', 'information', 'taarifa'].includes(parsed.normalizedText)) {
      await store.updateConversation(conversation.id, {
        bot_state: {
          menu: 'INFO_TOPICS',
          unknownAttempts: 0,
          consentedAt: now.toISOString(),
        },
      });
      await sendTopicsList(phoneE164, lang, store, whatsapp);
      return;
    }

    if (
      parsed.interactiveId === BUTTON_IDS.CONSENT_CONTINUE ||
      ['1', 'yes', 'continue', 'ok', 'hi', 'hello', 'endelea', 'ndiyo'].includes(
        parsed.normalizedText,
      )
    ) {
      await store.updateConversation(conversation.id, {
        bot_state: {
          menu: 'MAIN_MENU',
          unknownAttempts: 0,
          consentedAt: now.toISOString(),
        },
      });
      await sendMainMenu(phoneE164, lang, whatsapp);
      return;
    }

    // Re-prompt Welcome consent
    await whatsapp.sendReplyButtons(phoneE164, copy.welcome, copy.welcomeButtons);
    return;
  }

  // Global "0" or "MENU" or Main Menu button
  if (
    parsed.interactiveId === BUTTON_IDS.MAIN_MENU ||
    parsed.normalizedText === '0' ||
    parsed.normalizedText === 'menu'
  ) {
    await store.updateConversation(conversation.id, {
      bot_state: { ...conversation.bot_state, menu: 'MAIN_MENU', unknownAttempts: 0 },
    });
    await sendMainMenu(phoneE164, lang, whatsapp);
    return;
  }

  // Handoff confirmation step (confidentiality notice already shown)
  if (currentMenu === 'HANDOFF_CONSENT') {
    if (
      parsed.interactiveId === BUTTON_IDS.HANDOFF_CONFIRM ||
      ['1', 'yes', 'connect', 'ndiyo', 'yes, connect me'].includes(parsed.normalizedText)
    ) {
      await activateHumanHandoff({ conversation, phoneE164, lang, config, now, store, whatsapp });
      return;
    }

    if (
      parsed.interactiveId === BUTTON_IDS.HANDOFF_CANCEL ||
      ['2', 'no', 'back', 'cancel', 'hapana', 'no, go back'].includes(parsed.normalizedText)
    ) {
      await store.updateConversation(conversation.id, {
        bot_state: { ...conversation.bot_state, menu: 'MAIN_MENU', unknownAttempts: 0 },
      });
      await whatsapp.sendText(phoneE164, copy.handoffCancelled);
      await sendMainMenu(phoneE164, lang, whatsapp);
      return;
    }
  }

  // Topic selection from list_reply ("topic:<key>") or typed number in INFO_TOPICS
  if (parsed.interactiveId?.startsWith('topic:')) {
    const topicKey = parsed.interactiveId.slice('topic:'.length);
    await sendTopicArticle({
      conversation,
      topicKey,
      phoneE164,
      lang,
      config,
      now,
      store,
      whatsapp,
    });
    return;
  }

  if (currentMenu === 'INFO_TOPICS') {
    const resources = await store.getActiveResources();
    const numericIdx = Number.parseInt(parsed.normalizedText, 10);
    if (
      Number.isInteger(numericIdx) &&
      numericIdx >= 1 &&
      numericIdx <= Math.min(resources.length, 10)
    ) {
      const selected = resources[numericIdx - 1];
      if (selected) {
        await sendTopicArticle({
          conversation,
          topicKey: selected.topic_key,
          phoneE164,
          lang,
          config,
          now,
          store,
          whatsapp,
        });
        return;
      }
    }
  }

  // Interactive button actions from Main Menu or Post-Article buttons
  if (
    parsed.interactiveId === BUTTON_IDS.MENU_INFO ||
    parsed.interactiveId === BUTTON_IDS.INFO_MORE_TOPICS ||
    ['info', 'information', 'topics', 'taarifa'].includes(parsed.normalizedText) ||
    (parsed.normalizedText === '1' && currentMenu !== 'INFO_TOPICS')
  ) {
    await store.updateConversation(conversation.id, {
      bot_state: { ...conversation.bot_state, menu: 'INFO_TOPICS', unknownAttempts: 0 },
    });
    await sendTopicsList(phoneE164, lang, store, whatsapp);
    return;
  }

  if (
    parsed.interactiveId === BUTTON_IDS.MENU_SERVICES ||
    ['service', 'services', 'directory', 'clinic', 'huduma'].includes(parsed.normalizedText) ||
    (parsed.normalizedText === '2' && currentMenu !== 'INFO_TOPICS')
  ) {
    await store.updateConversation(conversation.id, {
      bot_state: { ...conversation.bot_state, menu: 'SERVICES_LIST', unknownAttempts: 0 },
    });
    await sendServicesDirectory(phoneE164, lang, config, store, whatsapp);
    return;
  }

  if (
    parsed.interactiveId === BUTTON_IDS.MENU_TALK ||
    ['talk', 'counselor', 'counsellor', 'human', 'help', 'someone', 'mshauri'].includes(
      parsed.normalizedText,
    ) ||
    (parsed.normalizedText === '3' && currentMenu !== 'INFO_TOPICS')
  ) {
    await store.updateConversation(conversation.id, {
      bot_state: { ...conversation.bot_state, menu: 'HANDOFF_CONSENT', unknownAttempts: 0 },
    });
    await whatsapp.sendReplyButtons(phoneE164, copy.handoffNotice, copy.handoffButtons);
    return;
  }

  // Keyword fallback anywhere in BOT mode (stress, exam, sleep, anxiety, mood, friend, grief)
  const keywordTopic = matchTopicKeyword(parsed.normalizedText);
  if (keywordTopic) {
    await sendTopicArticle({
      conversation,
      topicKey: keywordTopic,
      phoneE164,
      lang,
      config,
      now,
      store,
      whatsapp,
    });
    return;
  }

  // Greeting while already consented -> show Main Menu directly
  if (['hi', 'hello', 'hey', 'habari', 'mambo', 'start'].includes(parsed.normalizedText)) {
    await store.updateConversation(conversation.id, {
      bot_state: { ...conversation.bot_state, menu: 'MAIN_MENU', unknownAttempts: 0 },
    });
    await sendMainMenu(phoneE164, lang, whatsapp);
    return;
  }

  // Unknown input handling (re-send current menu; after 2 failures offer [Talk to someone])
  const attempts = (conversation.bot_state.unknownAttempts ?? 0) + 1;
  await store.updateConversation(conversation.id, {
    bot_state: { ...conversation.bot_state, unknownAttempts: attempts },
  });

  await whatsapp.sendText(phoneE164, copy.unknownInput);
  await resendCurrentMenu(currentMenu, phoneE164, lang, store, whatsapp);

  if (attempts >= 2) {
    await whatsapp.sendReplyButtons(phoneE164, copy.unknownOfferHuman, [
      { id: BUTTON_IDS.MENU_TALK, title: copy.mainMenuButtons[2].title },
      { id: BUTTON_IDS.MAIN_MENU, title: copy.afterInfoButtons[2].title },
    ]);
  }
}

async function sendMainMenu(
  phoneE164: string,
  lang: LanguageCode,
  whatsapp: WhatsAppClient,
): Promise<void> {
  const copy = getMessages(lang);
  await whatsapp.sendReplyButtons(phoneE164, copy.mainMenuBody, copy.mainMenuButtons);
}

async function sendTopicsList(
  phoneE164: string,
  lang: LanguageCode,
  store: MsaadaStore,
  whatsapp: WhatsAppClient,
): Promise<void> {
  const copy = getMessages(lang);
  const resources = (await store.getActiveResources()).slice(0, 10);
  const rows = resources.map((r, idx) => ({
    id: `topic:${r.topic_key}`,
    title: `${idx + 1}. ${r.title}`,
    description: `Last verified: ${formatLastVerifiedDate(r.last_verified_at)}`,
  }));

  await whatsapp.sendListMessage(
    phoneE164,
    copy.chooseTopicPrompt,
    copy.chooseTopicButtonLabel,
    copy.chooseTopicSectionTitle,
    rows,
  );
}

async function sendTopicArticle(params: {
  conversation: StoredConversation;
  topicKey: string;
  phoneE164: string;
  lang: LanguageCode;
  config: RuntimeConfig;
  now: Date;
  store: MsaadaStore;
  whatsapp: WhatsAppClient;
}): Promise<void> {
  const { conversation, topicKey, phoneE164, lang, config, now, store, whatsapp } = params;
  const copy = getMessages(lang);
  const resource = await store.getResourceByTopicKey(topicKey);

  if (!resource) {
    await whatsapp.sendText(phoneE164, copy.topicNotFound);
    await sendTopicsList(phoneE164, lang, store, whatsapp);
    return;
  }

  await store.updateConversation(conversation.id, {
    bot_state: {
      ...conversation.bot_state,
      menu: 'INFO_ARTICLE',
      lastTopicKey: resource.topic_key,
      lastTopicTitle: resource.title,
      unknownAttempts: 0,
    },
  });

  await store.incrementDailyStat({
    date: now.toISOString().slice(0, 10),
    topicKeyViewed: resource.topic_key,
  });

  const body = lang === 'sw' ? resource.body_sw : resource.body_en;
  const chunks = formatVerifiedResourceReply({
    title: resource.title,
    body,
    lastVerifiedAt: resource.last_verified_at,
    helpline: config.nationalHelpline,
    lang,
  });

  for (const chunk of chunks) {
    await whatsapp.sendText(phoneE164, chunk);
  }

  await whatsapp.sendReplyButtons(phoneE164, copy.afterInfoPrompt, copy.afterInfoButtons);
}

async function sendServicesDirectory(
  phoneE164: string,
  lang: LanguageCode,
  config: RuntimeConfig,
  store: MsaadaStore,
  whatsapp: WhatsAppClient,
): Promise<void> {
  const copy = getMessages(lang);
  const services = await store.getActiveServices();

  if (services.length === 0) {
    await whatsapp.sendText(
      phoneE164,
      `${copy.servicesEmpty}\n\n${copy.emergencyDisclaimer(config.nationalHelpline)}`,
    );
  } else {
    const lines = services.map((s, idx) => {
      const verified = copy.lastVerifiedLabel(formatLastVerifiedDate(s.last_verified_at));
      return `${idx + 1}. *${s.name}* (${s.type})\n   Phone: ${s.phone}\n   Hours: ${s.hours}\n   Location: ${s.location}\n   ${verified}`;
    });
    const text = `${copy.servicesHeader}\n\n${lines.join('\n\n')}\n\n${copy.emergencyDisclaimer(
      config.nationalHelpline,
    )}`;
    await whatsapp.sendText(phoneE164, text);
  }

  await whatsapp.sendReplyButtons(phoneE164, copy.afterInfoPrompt, [
    { id: BUTTON_IDS.MENU_TALK, title: copy.mainMenuButtons[2].title },
    { id: BUTTON_IDS.MAIN_MENU, title: copy.afterInfoButtons[2].title },
  ]);
}

async function activateHumanHandoff(params: {
  conversation: StoredConversation;
  phoneE164: string;
  lang: LanguageCode;
  config: RuntimeConfig;
  now: Date;
  store: MsaadaStore;
  whatsapp: WhatsAppClient;
}): Promise<void> {
  const { conversation, phoneE164, lang, config, now, store, whatsapp } = params;
  const nowIso = now.toISOString();

  await store.updateConversation(conversation.id, {
    status: 'WAITING_HUMAN',
    handoff_requested_at: nowIso,
    closed_at: null,
    bot_state: {
      ...conversation.bot_state,
      menu: 'HANDOFF_CONSENT',
      unknownAttempts: 0,
    },
  });

  await store.insertMessage({
    conversation_id: conversation.id,
    direction: 'out',
    sender_type: 'system',
    body: `User confirmed anonymous referral (${conversation.session_code}). Waiting for a counsellor.`,
  });

  await store.incrementDailyStat({
    date: nowIso.slice(0, 10),
    referralRequestsDelta: 1,
  });

  await store.writeAuditLog({
    actor: 'user:whatsapp',
    action: 'HANDOFF_REQUESTED',
    target: conversation.id,
    metadata: {
      session_code: conversation.session_code,
      topic_key: conversation.bot_state.lastTopicKey ?? null,
    },
  });

  await sendHandoffConfirmationMessage(
    phoneE164,
    conversation.session_code,
    lang,
    config,
    now,
    whatsapp,
  );
}

async function sendHandoffConfirmationMessage(
  phoneE164: string,
  sessionCode: string,
  lang: LanguageCode,
  config: RuntimeConfig,
  now: Date,
  whatsapp: WhatsAppClient,
): Promise<void> {
  const copy = getMessages(lang);
  const hoursStatus = checkServiceHours(config.serviceHours, now);

  const message = hoursStatus.isOpen
    ? copy.handoffConfirmed(sessionCode, config.serviceHours.displayLabel, config.nationalHelpline)
    : copy.handoffOutsideHours(sessionCode, hoursStatus.nextOpeningLabel, config.nationalHelpline);

  await whatsapp.sendText(phoneE164, message);
}

async function resendCurrentMenu(
  menu: BotMenuState,
  phoneE164: string,
  lang: LanguageCode,
  store: MsaadaStore,
  whatsapp: WhatsAppClient,
): Promise<void> {
  const copy = getMessages(lang);
  switch (menu) {
    case 'INFO_TOPICS':
      await sendTopicsList(phoneE164, lang, store, whatsapp);
      break;
    case 'HANDOFF_CONSENT':
      await whatsapp.sendReplyButtons(phoneE164, copy.handoffNotice, copy.handoffButtons);
      break;
    case 'INFO_ARTICLE':
      await whatsapp.sendReplyButtons(phoneE164, copy.afterInfoPrompt, copy.afterInfoButtons);
      break;
    default:
      await sendMainMenu(phoneE164, lang, whatsapp);
      break;
  }
}
