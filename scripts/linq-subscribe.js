// Registers our webhook with Linq and stores the signing secret in .env.
// The secret is never printed. Run once after PUBLIC_URL points at the live server:
//   npm run linq:subscribe

import { readFile, writeFile } from 'node:fs/promises';

const { LINQ_API_KEY, PUBLIC_URL, LINQ_PHONE } = process.env;
const base = process.env.LINQ_API_BASE || 'https://api.linqapp.com/api/partner/v3';

if (!LINQ_API_KEY) throw new Error('Set LINQ_API_KEY in .env first.');
if (!PUBLIC_URL?.startsWith('https://')) throw new Error('Set PUBLIC_URL in .env to the live https:// address first.');

const res = await fetch(`${base}/webhook-subscriptions`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${LINQ_API_KEY}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    target_url: `${PUBLIC_URL.replace(/\/$/, '')}/webhooks/linq?version=2026-02-03`,
    subscribed_events: ['message.received'],
    ...(LINQ_PHONE ? { phone_numbers: [LINQ_PHONE] } : {}),
  }),
});
const body = await res.json().catch(() => ({}));
if (!res.ok) throw new Error(`Linq said ${res.status}: ${JSON.stringify(body).slice(0, 300)}`);

const secret = body.signing_secret ?? body.data?.signing_secret;
if (!secret) throw new Error('No signing_secret in the response. Check the Linq dashboard.');

let env = await readFile('.env', 'utf8').catch(() => '');
env = /^LINQ_WEBHOOK_SECRET=.*$/m.test(env)
  ? env.replace(/^LINQ_WEBHOOK_SECRET=.*$/m, `LINQ_WEBHOOK_SECRET=${secret}`)
  : `${env.trimEnd()}\nLINQ_WEBHOOK_SECRET=${secret}\n`;
await writeFile('.env', env, { mode: 0o600 });

console.log(`Webhook registered (id: ${body.id ?? body.data?.id ?? 'see dashboard'}). Secret saved to .env.`);
console.log('Also set LINQ_WEBHOOK_SECRET on your host if it does not read this .env file.');
