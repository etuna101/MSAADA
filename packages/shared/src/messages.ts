import type { LanguageCode } from './types.js';

/**
 * Bilingual bot copy for MSaada.
 * NOTE: Every Kiswahili (`sw`) string below is marked `NEEDS NATIVE REVIEW`
 * before production launch (see ASSUMPTIONS.md).
 */

export interface ReplyButtonDef {
  id: string;
  title: string; // Max 20 chars per WhatsApp Cloud API limit
}

export const BUTTON_IDS = {
  CONSENT_CONTINUE: 'consent_continue',
  CONSENT_STOP: 'consent_stop',
  MENU_INFO: 'menu_info',
  MENU_SERVICES: 'menu_services',
  MENU_TALK: 'menu_talk',
  INFO_MORE_TOPICS: 'info_more_topics',
  MAIN_MENU: 'main_menu',
  HANDOFF_CONFIRM: 'handoff_confirm',
  HANDOFF_CANCEL: 'handoff_cancel',
  HUMAN_END_YES: 'human_end_yes',
  HUMAN_END_NO: 'human_end_no',
} as const;

export const TOPIC_KEYS = [
  'exam_stress',
  'sleep',
  'anxiety',
  'low_mood',
  'helping_friend',
  'grief_loss',
] as const;

export type TopicKey = (typeof TOPIC_KEYS)[number];

export interface LocalizedMessages {
  welcome: string;
  welcomeButtons: [ReplyButtonDef, ReplyButtonDef];
  mainMenuBody: string;
  mainMenuButtons: [ReplyButtonDef, ReplyButtonDef, ReplyButtonDef];
  chooseTopicPrompt: string;
  chooseTopicButtonLabel: string;
  chooseTopicSectionTitle: string;
  afterInfoPrompt: string;
  afterInfoButtons: [ReplyButtonDef, ReplyButtonDef, ReplyButtonDef];
  servicesHeader: string;
  servicesEmpty: string;
  handoffNotice: string;
  handoffButtons: [ReplyButtonDef, ReplyButtonDef];
  handoffConfirmed: (sessionCode: string, serviceHoursLabel: string, helpline: string) => string;
  handoffOutsideHours: (sessionCode: string, nextOpeningLabel: string, helpline: string) => string;
  handoffCancelled: string;
  alreadyInHumanQueue: (sessionCode: string) => string;
  humanEndConfirmPrompt: string;
  humanEndConfirmButtons: [ReplyButtonDef, ReplyButtonDef];
  humanChatKeptOpen: string;
  chatClosedByUser: string;
  chatClosedByCounselor: string;
  optedOutGoodbye: string;
  unknownInput: string;
  unknownOfferHuman: string;
  riskEscalationReply: (helpline: string) => string;
  lastVerifiedLabel: (formattedDate: string) => string;
  emergencyDisclaimer: (helpline: string) => string;
  topicNotFound: string;
}

const EN_MESSAGES: LocalizedMessages = {
  welcome:
    'Hi, welcome to MSaada. Whether it is everyday stress like exams or something heavier, you are in the right place. MSaada gives checked information and can connect you to a trained person. This is not an emergency service. We do not ask for your name. Do you want to continue?',
  welcomeButtons: [
    { id: BUTTON_IDS.CONSENT_CONTINUE, title: 'Continue' },
    { id: BUTTON_IDS.CONSENT_STOP, title: 'Stop' },
  ],
  mainMenuBody: 'How can MSaada help you today? Choose an option below (or reply 1, 2, or 3):',
  mainMenuButtons: [
    { id: BUTTON_IDS.MENU_INFO, title: 'Information' },
    { id: BUTTON_IDS.MENU_SERVICES, title: 'Find a service' },
    { id: BUTTON_IDS.MENU_TALK, title: 'Talk to someone' },
  ],
  chooseTopicPrompt: 'Choose a topic below to read checked, practical information:',
  chooseTopicButtonLabel: 'Choose a topic',
  chooseTopicSectionTitle: 'Mental Health Topics',
  afterInfoPrompt: 'What would you like to do next?',
  afterInfoButtons: [
    { id: BUTTON_IDS.INFO_MORE_TOPICS, title: 'More topics' },
    { id: BUTTON_IDS.MENU_TALK, title: 'Talk to someone' },
    { id: BUTTON_IDS.MAIN_MENU, title: 'Main menu' },
  ],
  servicesHeader: 'Here are vetted support services near DeKUT and nationally:',
  servicesEmpty:
    'No services are currently listed. Choose "Talk to someone" to reach a campus counsellor.',
  handoffNotice:
    'Your phone number is not shown to the counsellor. They will only see a reference code like MS-4092. Only trained counsellors can read this chat. You can stop at any time by sending STOP. Do you want to continue?',
  handoffButtons: [
    { id: BUTTON_IDS.HANDOFF_CONFIRM, title: 'Yes, connect me' },
    { id: BUTTON_IDS.HANDOFF_CANCEL, title: 'No, go back' },
  ],
  handoffConfirmed: (sessionCode, serviceHoursLabel, helpline) =>
    `Thank you. Your reference code is ${sessionCode}. A trained counsellor will reply here, usually within 15 minutes during service hours (${serviceHoursLabel}). If you need help right now, call ${helpline}.`,
  handoffOutsideHours: (sessionCode, nextOpeningLabel, helpline) =>
    `Thank you. Your reference code is ${sessionCode}. Our counsellors are currently offline and will next be available ${nextOpeningLabel}. Your request is saved in the queue. If you need help right now, call ${helpline}.`,
  handoffCancelled: 'No problem. You have not been connected to a counsellor.',
  alreadyInHumanQueue: (sessionCode) =>
    `Your message has been added to your chat (${sessionCode}). A trained counsellor will reply here soon. Reply 0 to return to the menu or STOP to opt out.`,
  humanEndConfirmPrompt:
    'You are currently connected with a counsellor. Do you want to end this chat and return to the main menu?',
  humanEndConfirmButtons: [
    { id: BUTTON_IDS.HUMAN_END_YES, title: 'End chat' },
    { id: BUTTON_IDS.HUMAN_END_NO, title: 'Keep chatting' },
  ],
  humanChatKeptOpen: 'Okay, your chat stays open. You can keep writing here.',
  chatClosedByUser: 'Your chat has been closed. You can return to MSaada any time.',
  chatClosedByCounselor:
    'This counselling session has now been closed. Thank you for reaching out to MSaada. Send any message whenever you want to use the menu again.',
  optedOutGoodbye:
    'You have been opted out of MSaada and your contact record has been removed. This is not an emergency service. If you ever need urgent help, call the helpline. Send any message to start fresh later.',
  unknownInput: 'Sorry, I did not get that. Please tap a button or reply 1, 2 or 3.',
  unknownOfferHuman:
    'It looks like you might want personal support. You can tap "Talk to someone" below or reply 3.',
  riskEscalationReply: (helpline) =>
    `It sounds like you may be going through a really hard time right now, and your safety matters. You do not have to carry this alone. Please call the national helpline right now: ${helpline}. We have also marked your chat as Priority for a trained counsellor. Reply YES or tap below if you want us to connect you right away.`,
  lastVerifiedLabel: (formattedDate) => `Last verified: ${formattedDate}`,
  emergencyDisclaimer: (helpline) =>
    `This is not an emergency service. If you are in danger or thinking of harming yourself, call the national helpline: ${helpline}.`,
  topicNotFound:
    'Sorry, that topic is temporarily unavailable. Please choose another topic from the list.',
};

// NEEDS NATIVE REVIEW — Kiswahili translations must be reviewed by a native Kenyan Kiswahili speaker before launch.
const SW_MESSAGES: LocalizedMessages = {
  welcome:
    '[NEEDS NATIVE REVIEW] Habari, karibu MSaada. Iwe ni msongo wa mawazo wa kila siku kama mitihani au jambo zito zaidi, uko mahali salama. MSaada inakupa taarifa zilizothibitishwa na inaweza kukuunganisha na mshauri aliyepewa mafunzo. Hii si huduma ya dharura. Hatuulizi jina lako. Je, ungependa kuendelea?',
  welcomeButtons: [
    { id: BUTTON_IDS.CONSENT_CONTINUE, title: 'Endelea' },
    { id: BUTTON_IDS.CONSENT_STOP, title: 'Simama' },
  ],
  mainMenuBody:
    '[NEEDS NATIVE REVIEW] MSaada inaweza kukusaidiaje leo? Chagua hapa chini (au jibu 1, 2, au 3):',
  mainMenuButtons: [
    { id: BUTTON_IDS.MENU_INFO, title: 'Taarifa' },
    { id: BUTTON_IDS.MENU_SERVICES, title: 'Tafuta huduma' },
    { id: BUTTON_IDS.MENU_TALK, title: 'Ongea na mtu' },
  ],
  chooseTopicPrompt: '[NEEDS NATIVE REVIEW] Chagua mada ili kusoma taarifa zilizothibitishwa:',
  chooseTopicButtonLabel: 'Chagua mada',
  chooseTopicSectionTitle: 'Mada za Afya ya Akili',
  afterInfoPrompt: '[NEEDS NATIVE REVIEW] Ungependa kufanya nini sasa?',
  afterInfoButtons: [
    { id: BUTTON_IDS.INFO_MORE_TOPICS, title: 'Mada zaidi' },
    { id: BUTTON_IDS.MENU_TALK, title: 'Ongea na mtu' },
    { id: BUTTON_IDS.MAIN_MENU, title: 'Menyu kuu' },
  ],
  servicesHeader:
    '[NEEDS NATIVE REVIEW] Hizi ni huduma zilizothibitishwa karibu na DeKUT na kitaifa:',
  servicesEmpty:
    '[NEEDS NATIVE REVIEW] Hakuna huduma zilizoorodheshwa kwa sasa. Chagua "Ongea na mtu".',
  handoffNotice:
    '[NEEDS NATIVE REVIEW] Namba yako ya simu haionekani kwa mshauri. Ataona tu namba ya rejea kama MS-4092. Washauri waliopewa mafunzo pekee ndio wanaweza kusoma mazungumzo haya. Unaweza kusimama wakati wowote kwa kutuma STOP. Je, ungependa kuendelea?',
  handoffButtons: [
    { id: BUTTON_IDS.HANDOFF_CONFIRM, title: 'Ndiyo, niunganishe' },
    { id: BUTTON_IDS.HANDOFF_CANCEL, title: 'Hapana, rudi' },
  ],
  handoffConfirmed: (sessionCode, serviceHoursLabel, helpline) =>
    `[NEEDS NATIVE REVIEW] Asante. Namba yako ya rejea ni ${sessionCode}. Mshauri atajibu hapa, kwa kawaida ndani ya dakika 15 wakati wa saa za kazi (${serviceHoursLabel}). Ukihitaji msaada wa haraka sasa, piga ${helpline}.`,
  handoffOutsideHours: (sessionCode, nextOpeningLabel, helpline) =>
    `[NEEDS NATIVE REVIEW] Asante. Namba yako ya rejea ni ${sessionCode}. Washauri wetu hawako mtandaoni sasa na watapatikana ${nextOpeningLabel}. Ombi lako limehifadhiwa. Ukihitaji msaada sasa, piga ${helpline}.`,
  handoffCancelled: '[NEEDS NATIVE REVIEW] Sawa. Hujaunganishwa na mshauri.',
  alreadyInHumanQueue: (sessionCode) =>
    `[NEEDS NATIVE REVIEW] Ujumbe wako umeongezwa (${sessionCode}). Mshauri atajibu hapa hivi karibuni. Jibu 0 kurudi menyu au STOP kuondoka.`,
  humanEndConfirmPrompt:
    '[NEEDS NATIVE REVIEW] Kwa sasa umeunganishwa na mshauri. Je, ungependa kumaliza mazungumzo haya na kurudi kwenye menyu kuu?',
  humanEndConfirmButtons: [
    { id: BUTTON_IDS.HUMAN_END_YES, title: 'Maliza mazungumzo' },
    { id: BUTTON_IDS.HUMAN_END_NO, title: 'Endelea kuongea' },
  ],
  humanChatKeptOpen: '[NEEDS NATIVE REVIEW] Sawa, mazungumzo yanaendelea. Unaweza kuandika hapa.',
  chatClosedByUser: '[NEEDS NATIVE REVIEW] Mazungumzo yamefungwa. Karibu tena wakati wowote.',
  chatClosedByCounselor:
    '[NEEDS NATIVE REVIEW] Kikao hiki kimefungwa. Asante kwa kuwasiliana na MSaada. Tuma ujumbe wowote kuanza tena.',
  optedOutGoodbye:
    '[NEEDS NATIVE REVIEW] Umeondolewa kwenye MSaada na taarifa yako ya mawasiliano imefutwa. Hii si huduma ya dharura. Tuma ujumbe wowote ukihitaji kuanza upya.',
  unknownInput:
    '[NEEDS NATIVE REVIEW] Samahani, sijaelewa. Tafadhali bonyeza kitufe au jibu 1, 2 au 3.',
  unknownOfferHuman:
    '[NEEDS NATIVE REVIEW] Inaonekana ungependa msaada wa moja kwa moja. Bonyeza "Ongea na mtu" au jibu 3.',
  riskEscalationReply: (helpline) =>
    `[NEEDS NATIVE REVIEW] Inaonekana unapitia wakati mgumu sana sasa, na usalama wako ni muhimu. Tafadhali piga simu ya msaada sasa hivi: ${helpline}. Tumeweka mazungumzo yako kama Kipaumbele kwa mshauri.`,
  lastVerifiedLabel: (formattedDate) => `Ilithibitishwa mwisho: ${formattedDate}`,
  emergencyDisclaimer: (helpline) =>
    `Hii si huduma ya dharura. Ikiwa uko hatarini au unafikiria kujidhuru, piga simu ya msaada wa kitaifa: ${helpline}.`,
  topicNotFound: '[NEEDS NATIVE REVIEW] Samahani, mada hiyo haipatikani kwa sasa.',
};

export function getMessages(lang: LanguageCode = 'en'): LocalizedMessages {
  return lang === 'sw' ? SW_MESSAGES : EN_MESSAGES;
}

/**
 * Formats an ISO timestamp or Date as "DD MMM YYYY" (e.g. "15 Nov 2026") for "Last verified" lines.
 */
export function formatLastVerifiedDate(dateInput: string | Date): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) {
    return 'Unknown date';
  }
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/**
 * Splits verified article body into at most 2 WhatsApp-friendly chunks (~900 chars each),
 * and appends "Last verified: {date}" + the mandatory R8 non-emergency disclaimer.
 */
export function formatVerifiedResourceReply(params: {
  title: string;
  body: string;
  lastVerifiedAt: string | Date;
  helpline: string;
  lang?: LanguageCode;
  maxBodyChars?: number;
}): string[] {
  const lang = params.lang ?? 'en';
  const copy = getMessages(lang);
  const maxChars = params.maxBodyChars ?? 900;
  const formattedDate = formatLastVerifiedDate(params.lastVerifiedAt);
  const footer = `\n\n${copy.lastVerifiedLabel(formattedDate)}\n\n${copy.emergencyDisclaimer(params.helpline)}`;

  const headerAndBody = `*${params.title}*\n\n${params.body.trim()}`;

  if (headerAndBody.length <= maxChars) {
    return [`${headerAndBody}${footer}`];
  }

  // Split cleanly at paragraph or sentence boundary near half/maxChars
  const splitLimit = Math.min(maxChars, Math.ceil(headerAndBody.length / 2) + 80);
  let splitIndex = headerAndBody.lastIndexOf('\n\n', splitLimit);
  if (splitIndex < 150) {
    splitIndex = headerAndBody.lastIndexOf('. ', splitLimit);
    if (splitIndex !== -1) splitIndex += 1;
  }
  if (splitIndex < 150) {
    splitIndex = headerAndBody.lastIndexOf(' ', splitLimit);
  }
  if (splitIndex < 100) {
    splitIndex = splitLimit;
  }

  const part1 = headerAndBody.slice(0, splitIndex).trim();
  const part2 = `${headerAndBody.slice(splitIndex).trim()}${footer}`;
  return [part1, part2];
}
