import type { ReplyButtonDef } from '@msaada/shared';
import { logger } from './logger.js';

export interface ListRowDef {
  id: string;
  title: string; // Max 24 chars per WhatsApp Cloud API
  description?: string; // Max 72 chars
}

export interface WhatsAppSendResult {
  waMessageId?: string;
}

export interface WhatsAppClient {
  sendText(toPhoneE164: string, body: string): Promise<WhatsAppSendResult>;
  sendReplyButtons(
    toPhoneE164: string,
    body: string,
    buttons: ReplyButtonDef[],
  ): Promise<WhatsAppSendResult>;
  sendListMessage(
    toPhoneE164: string,
    body: string,
    buttonLabel: string,
    sectionTitle: string,
    rows: ListRowDef[],
  ): Promise<WhatsAppSendResult>;
  sendTemplate(
    toPhoneE164: string,
    templateName: string,
    bodyParams: string[],
  ): Promise<WhatsAppSendResult>;
}

interface GraphApiResponse {
  messages?: Array<{ id?: string }>;
  error?: { message?: string; code?: number };
}

function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return `${str.slice(0, maxLen - 1)}…`;
}

export class MetaWhatsAppClient implements WhatsAppClient {
  private readonly apiBase: string;

  constructor(
    private readonly token: string,
    private readonly phoneNumberId: string,
    apiVersion = 'v21.0',
  ) {
    this.apiBase = `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`;
  }

  private async post(payload: Record<string, unknown>): Promise<WhatsAppSendResult> {
    const res = await fetch(this.apiBase, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        ...payload,
      }),
    });

    const data = (await res.json()) as GraphApiResponse;
    if (!res.ok) {
      logger.error('whatsapp_api_error', {
        status: res.status,
        code: data.error?.code,
      });
      throw new Error(`WhatsApp Cloud API failed with status ${res.status}`);
    }

    return { waMessageId: data.messages?.[0]?.id };
  }

  async sendText(toPhoneE164: string, body: string): Promise<WhatsAppSendResult> {
    const to = toPhoneE164.replace(/^\+/, '');
    return this.post({
      to,
      type: 'text',
      text: { preview_url: false, body },
    });
  }

  async sendReplyButtons(
    toPhoneE164: string,
    body: string,
    buttons: ReplyButtonDef[],
  ): Promise<WhatsAppSendResult> {
    const to = toPhoneE164.replace(/^\+/, '');
    const safeButtons = buttons.slice(0, 3).map((b) => ({
      type: 'reply',
      reply: {
        id: b.id,
        title: truncate(b.title, 20),
      },
    }));

    return this.post({
      to,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: body },
        action: { buttons: safeButtons },
      },
    });
  }

  async sendListMessage(
    toPhoneE164: string,
    body: string,
    buttonLabel: string,
    sectionTitle: string,
    rows: ListRowDef[],
  ): Promise<WhatsAppSendResult> {
    const to = toPhoneE164.replace(/^\+/, '');
    const safeRows = rows.slice(0, 10).map((r) => ({
      id: r.id,
      title: truncate(r.title, 24),
      ...(r.description ? { description: truncate(r.description, 72) } : {}),
    }));

    return this.post({
      to,
      type: 'interactive',
      interactive: {
        type: 'list',
        body: { text: body },
        action: {
          button: truncate(buttonLabel, 20),
          sections: [
            {
              title: truncate(sectionTitle, 24),
              rows: safeRows,
            },
          ],
        },
      },
    });
  }

  async sendTemplate(
    toPhoneE164: string,
    templateName: string,
    bodyParams: string[],
  ): Promise<WhatsAppSendResult> {
    const to = toPhoneE164.replace(/^\+/, '');
    return this.post({
      to,
      type: 'template',
      template: {
        name: templateName,
        language: { code: 'en' },
        components:
          bodyParams.length > 0
            ? [
                {
                  type: 'body',
                  parameters: bodyParams.map((text) => ({ type: 'text', text })),
                },
              ]
            : [],
      },
    });
  }
}
