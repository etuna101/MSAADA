/**
 * MSaada Local Webhook Simulator
 * Posts signed Meta WhatsApp Cloud API payloads to the local webhook server
 * so you can test and demo the full bot + counsellor inbox without a real phone.
 *
 * Usage:
 *   npm run simulate                  # Run scripted user -> handoff scenario
 *   npm run simulate -- --risk        # Include an R9 Priority risk escalation user
 *   npm run simulate -- --interactive # Interactive chat prompt in terminal
 */

import crypto from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

function loadDotEnv(): void {
  const envPath = resolve(process.cwd(), '.env');
  if (!existsSync(envPath)) return;
  const lines = readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed
      .slice(eqIdx + 1)
      .trim()
      .replace(/^['"]|['"]$/g, '');
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

const WEBHOOK_URL = (process.env.WEBHOOK_URL ?? 'http://localhost:3001/webhook').replace(/\/$/, '');
const APP_SECRET = process.env.WHATSAPP_APP_SECRET ?? 'your_meta_app_secret';

function signPayload(rawBody: string): string {
  const hex = crypto.createHmac('sha256', APP_SECRET).update(rawBody, 'utf8').digest('hex');
  return `sha256=${hex}`;
}

async function sendSimulatedMessage(params: {
  from: string;
  body?: string;
  buttonReply?: { id: string; title: string };
  listReply?: { id: string; title: string };
}): Promise<void> {
  const messageId = `wamid.sim.${Date.now()}.${crypto.randomInt(1000, 9999)}`;
  const msgType = params.buttonReply || params.listReply ? 'interactive' : 'text';
  const msg: Record<string, unknown> = {
    id: messageId,
    from: params.from,
    timestamp: String(Math.floor(Date.now() / 1000)),
  };

  if (params.buttonReply) {
    msg.type = 'interactive';
    msg.interactive = { type: 'button_reply', button_reply: params.buttonReply };
  } else if (params.listReply) {
    msg.type = 'interactive';
    msg.interactive = { type: 'list_reply', list_reply: params.listReply };
  } else {
    msg.type = 'text';
    msg.text = { body: params.body ?? 'Hi' };
  }

  const rawBody = JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'sim-waba',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              messages: [msg],
            },
          },
        ],
      },
    ],
  });

  const res = await fetch(WEBHOOK_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Hub-Signature-256': signPayload(rawBody),
    },
    body: rawBody,
  });

  const text = await res.text();
  console.log(`[SIM -> ${WEBHOOK_URL}] status=${res.status} type=${msgType} reply=${text}`);
  if (!res.ok) {
    throw new Error(`Webhook returned HTTP ${res.status}: ${text}`);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function runScripted(includeRisk: boolean): Promise<void> {
  const studentPhone = `2547${crypto.randomInt(10000000, 99999999)}`;
  console.log('--- Running MSaada scripted simulation ---');
  console.log('1) New user greeting -> Welcome + consent notice');
  await sendSimulatedMessage({ from: studentPhone, body: 'Hi' });
  await sleep(400);

  console.log('2) User taps Continue -> Main menu');
  await sendSimulatedMessage({
    from: studentPhone,
    buttonReply: { id: 'consent_continue', title: 'Continue' },
  });
  await sleep(400);

  console.log('3) User selects Exam stress topic');
  await sendSimulatedMessage({
    from: studentPhone,
    listReply: { id: 'topic:exam_stress', title: 'Exam stress' },
  });
  await sleep(400);

  console.log('4) User taps Talk to someone -> Confidentiality notice first');
  await sendSimulatedMessage({
    from: studentPhone,
    buttonReply: { id: 'menu_talk', title: 'Talk to someone' },
  });
  await sleep(400);

  console.log('5) User taps Yes, connect me -> Enters WAITING_HUMAN queue');
  await sendSimulatedMessage({
    from: studentPhone,
    buttonReply: { id: 'handoff_confirm', title: 'Yes, connect me' },
  });
  await sleep(400);

  console.log('6) User sends message visible in dashboard Inbox');
  await sendSimulatedMessage({
    from: studentPhone,
    body: 'Hello, I have three engineering CATs next week and I cannot sleep or focus.',
  });

  if (includeRisk) {
    await sleep(500);
    const riskPhone = `2547${crypto.randomInt(10000000, 99999999)}`;
    console.log('7) Simulating Priority R9 risk escalation user...');
    await sendSimulatedMessage({ from: riskPhone, body: 'Hi' });
    await sleep(400);
    await sendSimulatedMessage({
      from: riskPhone,
      body: 'I feel hopeless and want to die',
    });
  }

  console.log('--- Simulation complete! Check your Dashboard Inbox (Waiting tab) ---');
}

async function runInteractive(): Promise<void> {
  const rl = readline.createInterface({ input, output });
  const phone = `2547${crypto.randomInt(10000000, 99999999)}`;
  console.log('Interactive MSaada simulator started. Type a message (or "exit" to quit).');
  console.log('Shortcuts: /continue, /info, /services, /talk, /yes, /stop');

  try {
    while (true) {
      const line = (await rl.question('You > ')).trim();
      if (!line || line === 'exit' || line === 'quit') break;

      if (line === '/continue') {
        await sendSimulatedMessage({
          from: phone,
          buttonReply: { id: 'consent_continue', title: 'Continue' },
        });
      } else if (line === '/info') {
        await sendSimulatedMessage({
          from: phone,
          buttonReply: { id: 'menu_info', title: 'Information' },
        });
      } else if (line === '/services') {
        await sendSimulatedMessage({
          from: phone,
          buttonReply: { id: 'menu_services', title: 'Find a service' },
        });
      } else if (line === '/talk') {
        await sendSimulatedMessage({
          from: phone,
          buttonReply: { id: 'menu_talk', title: 'Talk to someone' },
        });
      } else if (line === '/yes') {
        await sendSimulatedMessage({
          from: phone,
          buttonReply: { id: 'handoff_confirm', title: 'Yes, connect me' },
        });
      } else if (line === '/stop') {
        await sendSimulatedMessage({ from: phone, body: 'STOP' });
      } else {
        await sendSimulatedMessage({ from: phone, body: line });
      }
    }
  } finally {
    rl.close();
  }
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  if (args.has('--interactive')) {
    await runInteractive();
  } else {
    await runScripted(args.has('--risk'));
  }
}

void main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  const cause =
    err instanceof Error && 'cause' in err && err.cause instanceof Error ? err.cause.message : '';
  console.error('Simulator error:', cause ? `${message} (${cause})` : message);
  if (message.includes('fetch failed') || cause.includes('ECONNREFUSED')) {
    console.error(
      `Hint: Could not reach ${WEBHOOK_URL}. Start the webhook server first in another terminal using "npm run dev" (or "npm run dev:webhook").`,
    );
  }
  process.exit(1);
});
