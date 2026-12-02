import type { ReplyButtonDef } from '@msaada/shared';
import type { ListRowDef, WhatsAppClient, WhatsAppSendResult } from '../lib/whatsapp.js';

export type SentWhatsAppCall =
  | { kind: 'text'; to: string; body: string }
  | { kind: 'buttons'; to: string; body: string; buttons: ReplyButtonDef[] }
  | {
      kind: 'list';
      to: string;
      body: string;
      buttonLabel: string;
      sectionTitle: string;
      rows: ListRowDef[];
    }
  | { kind: 'template'; to: string; templateName: string; bodyParams: string[] };

export class MockWhatsAppClient implements WhatsAppClient {
  public readonly sent: SentWhatsAppCall[] = [];
  private seq = 0;

  private nextId(): string {
    this.seq += 1;
    return `wamid.out.${this.seq}`;
  }

  sendText(toPhoneE164: string, body: string): Promise<WhatsAppSendResult> {
    this.sent.push({ kind: 'text', to: toPhoneE164, body });
    return Promise.resolve({ waMessageId: this.nextId() });
  }

  sendReplyButtons(
    toPhoneE164: string,
    body: string,
    buttons: ReplyButtonDef[],
  ): Promise<WhatsAppSendResult> {
    this.sent.push({ kind: 'buttons', to: toPhoneE164, body, buttons });
    return Promise.resolve({ waMessageId: this.nextId() });
  }

  sendListMessage(
    toPhoneE164: string,
    body: string,
    buttonLabel: string,
    sectionTitle: string,
    rows: ListRowDef[],
  ): Promise<WhatsAppSendResult> {
    this.sent.push({ kind: 'list', to: toPhoneE164, body, buttonLabel, sectionTitle, rows });
    return Promise.resolve({ waMessageId: this.nextId() });
  }

  sendTemplate(
    toPhoneE164: string,
    templateName: string,
    bodyParams: string[],
  ): Promise<WhatsAppSendResult> {
    this.sent.push({ kind: 'template', to: toPhoneE164, templateName, bodyParams });
    return Promise.resolve({ waMessageId: this.nextId() });
  }
}
