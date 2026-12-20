// Linq integration test with a fake Linq API and fictional data only.
// Sends signed webhooks the way Linq does and checks what we send back.

import http from 'node:http';
import { createHmac, randomBytes } from 'node:crypto';

const secretBytes = randomBytes(24);
process.env.LINQ_API_KEY = 'test-key';
process.env.LINQ_WEBHOOK_SECRET = `whsec_${secretBytes.toString('base64')}`;
process.env.LINQ_PHONE = '+15550100000';
process.env.HASH_SECRET = 'test-hash-secret';
process.env.ALLOW_PRIVATE_URLS = '1';
process.env.DATA_DIR = ':memory:';
process.env.RATE_LIMIT_PER_MIN = '1000'; // this test talks fast; smoke.js tests the limit
delete process.env.MS_INGEST_KEY;

const { createApp } = await import('../src/server.js');
const { verifyWebhook } = await import('../src/linq.js');

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(s.address().port)));

// Fake event page.
const fixture = http.createServer((_, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end('<title>AI Startup Mixer</title><meta name="theme-color" content="#F26B3A"><h1>AI Startup Mixer</h1>');
});
const fixturePort = await listen(fixture);

// Fake Linq API: records what we send.
const sent = [];
const linq = http.createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  sent.push({ method: req.method, path: req.url, auth: req.headers.authorization, body: body ? JSON.parse(body) : null });
  res.writeHead(req.url.endsWith('/typing') ? 204 : 200, { 'Content-Type': 'application/json' });
  res.end(req.url.endsWith('/typing') ? '' : '{"id":"msg_test"}');
});
process.env.LINQ_API_BASE = `http://127.0.0.1:${await listen(linq)}`;

const jobs = [];
let appPort;
const app = createApp({ publicUrl: () => `http://127.0.0.1:${appPort}`, onBackgroundJob: (p) => jobs.push(p) });
appPort = await listen(app);
const base = `http://127.0.0.1:${appPort}`;

function sign(id, ts, body) {
  return `v1,${createHmac('sha256', secretBytes).update(`${id}.${ts}.${body}`).digest('base64')}`;
}

let n = 0;
async function inbound(text, { badSig = false, eventId, wait = true } = {}) {
  const id = eventId ?? `evt_${++n}`;
  const body = JSON.stringify({
    api_version: 'v3',
    webhook_version: '2026-02-03',
    event_type: 'message.received',
    event_id: id,
    created_at: new Date().toISOString(),
    data: {
      id: `msg_in_${n}`,
      direction: 'inbound',
      chat: { id: 'chat_demo', owner_handle: { handle: '+15550100000' } },
      sender_handle: { handle: '+15550123456', is_me: false },
      parts: [{ type: 'text', value: text }],
    },
  });
  const ts = String(Math.floor(Date.now() / 1000));
  const r = await fetch(`${base}/webhooks/linq`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'webhook-id': id,
      'webhook-timestamp': ts,
      'webhook-signature': badSig ? 'v1,AAAA' : sign(id, ts, body),
    },
    body,
  });
  if (wait) await Promise.all(jobs.splice(0));
  return r.status;
}

const replies = () => sent.filter((s) => s.path.endsWith('/messages'));

try {
  // Signature checks.
  const now = Math.floor(Date.now() / 1000);
  const b = '{"x":1}';
  check('Valid signature accepted', verifyWebhook(b, { 'webhook-id': 'a', 'webhook-timestamp': String(now), 'webhook-signature': sign('a', now, b) }, process.env.LINQ_WEBHOOK_SECRET));
  check('Old timestamp rejected', !verifyWebhook(b, { 'webhook-id': 'a', 'webhook-timestamp': String(now - 400), 'webhook-signature': sign('a', now - 400, b) }, process.env.LINQ_WEBHOOK_SECRET));
  check('Bad signature gets 401', (await inbound('START', { badSig: true })) === 401);
  check('Nothing sent for bad signature', sent.length === 0);

  // Conversation through iMessage.
  const t0 = performance.now();
  check('START webhook gets 200', (await inbound('START')) === 200);
  const r1 = replies().at(-1);
  check('Reply goes to the same chat', r1?.path === '/chats/chat_demo/messages', r1?.path);
  check('Uses Bearer auth', r1?.auth === 'Bearer test-key');
  check('Asks for the event link', /link/i.test(r1?.body.message.parts[0].value ?? ''));
  check('Typing indicator sent', sent.some((s) => s.path === '/chats/chat_demo/typing'));

  await inbound(`http://127.0.0.1:${fixturePort}/e/mixer`);
  check('Event read via iMessage', /AI Startup Mixer/.test(replies().at(-1)?.body.message.parts[0].value ?? ''));

  const before = replies().length;
  await inbound('Aki Demo\nBuilding tiny iMessage tools\nlinkedin.com/in/aki-demo @aki_builds');
  const fin = replies().slice(before);
  const ms = Math.round(performance.now() - t0);
  check('Card sent as text + card image', fin[0]?.body.message.parts[0].type === 'text' && /\/card\.png$/.test(fin[0]?.body.message.parts[1]?.url ?? ''));
  check('QR image URL is ours', fin[0]?.body.message.parts[1]?.url?.startsWith(`${base}/p/`));
  check('Card link sent on its own for a preview', /^http.*\/p\/[\w-]+$/.test(fin[1]?.body.message.parts[0].value ?? ''));
  check('No consecutive text parts', fin.every((m) => m.body.message.parts.every((p, i, a) => !(i && p.type === 'text' && a[i - 1].type === 'text'))));
  check('Idempotency keys set', fin.every((m) => m.body.message.idempotency_key));
  check('Whole 3-turn flow is fast', ms < 15_000, `${ms} ms`);

  // Duplicate delivery is ignored.
  const count = replies().length;
  await inbound('START', { eventId: 'evt_dup' });
  await inbound('START', { eventId: 'evt_dup' });
  check('Duplicate event answered once', replies().length === count + 1);

  // Mirror and companion page.
  await inbound('call me on +44 7700 900123 or aki@example.com');
  await inbound('START');
  const { turns } = await (await fetch(`${base}/api/turns`)).json();
  const mirror = JSON.stringify(turns);
  check('Mirror keeps last 5 turns', turns.length === 5, `${turns.length}`);
  check('Mirror never quotes the profile answer', !/Aki Demo|aki-demo|aki_builds|tiny iMessage tools/.test(mirror) && mirror.includes('[profile answer: name'), mirror.slice(0, 300));
  check('Mirror hides card links', !/\/p\/[\w-]{6,}/.test(mirror));
  check('Mirror still shows START and the event page', mirror.includes('"START"') && mirror.includes('/e/mixer'));
  check('Mirror has no phone numbers or emails',
    !mirror.includes('5550123456') && !mirror.includes('7700') && !mirror.includes('aki@example.com'));
  // iMessage splits "text, link, link" into separate messages: they are read as one answer.
  await inbound('START');
  await inbound(`http://127.0.0.1:${fixturePort}/e/mixer`);
  const beforeSplit = replies().length;
  for (const part of ['Mei Tanaka, designer at Acme, building tools for small teams,', 'https://mei.example.com', ',', 'https://github.com/meidemo']) {
    await inbound(part, { wait: false });
  }
  await Promise.all(jobs.splice(0));
  const split = replies().slice(beforeSplit);
  const splitText = split.map((m) => m.body.message.parts.map((p) => p.value ?? p.url).join(' ')).join(' | ');
  const cardPage = split[1]?.body.message.parts[0].value ?? '';
  const cardHtml = cardPage.startsWith('http') ? await (await fetch(cardPage)).text() : '';
  check('Split iMessage answer makes one card', split.filter((m) => /\/card\.png$/.test(m.body.message.parts[1]?.url ?? '')).length === 1, splitText.slice(0, 300));
  check('No part of the split answer is read as a new event', !/Got it:|link to the event/.test(splitText));
  check('Late links are added to the card, the comma is ignored', split.length === 4 && split.slice(2).every((m) => /^Your card is updated: 1 link added\. Tap the card link I sent first to see it\./.test(m.body.message.parts[0].value)), `${split.length} messages`);
  check('Both split links end up on the card', cardHtml.includes('mei.example.com') && cardHtml.includes('github.com/meidemo'));
  // Even when a link comes seconds later, after the card is done.
  await new Promise((r) => setTimeout(r, 1200));
  await inbound('https://example.net/late-blog');
  const lateHtml = cardPage ? await (await fetch(cardPage)).text() : '';
  check('A link seconds later still goes on the card', /^Your card is updated: 1 link added/.test(replies().at(-1)?.body.message.parts[0].value ?? '') && lateHtml.includes('example.net/late-blog'));

  check('Mirror never names an added link', !/example\.(net|org|com)|github\.com\/meidemo/.test(JSON.stringify((await (await fetch(`${base}/api/turns`)).json()).turns)));

  const home = await fetch(`${base}/`);
  const html = await home.text();
  check('Companion page is 200', home.status === 200);
  const head = await fetch(`${base}/`, { method: 'HEAD' });
  check('HEAD on the home page is 200 with no body', head.status === 200 && (await head.text()) === '' && /text\/html/.test(head.headers.get('content-type') ?? ''));
  const headImg = await fetch(`${base}/assets/demo-screen.jpg`, { method: 'HEAD' });
  check('HEAD on the preview picture is 200', headImg.status === 200);
  check('One-tap START button with the send-as-is note', html.includes('href="sms:+15550100000?&amp;body=START%20(send%20as%20is%2C%20no%20need%20to%20edit)"') && html.includes('Text START on iMessage'));
  check('Page says what Hello Tag makes', html.includes('A profile card for each event, by text.'));
  check('Number is shown for people on a computer', html.includes('or text START to <span>+1 (555) 010-0000</span>'));
  check('Texting START means agreeing to the terms', html.includes('By texting START, you agree to our <a href="/terms">Terms</a>'));
  check('Wide screens link down to the web version', html.includes('<a class="try tap" href="#try">') && html.includes('<section id="try">'));
  check('No top-right label', !html.includes('iMessage · no app'));
  check('Web chat is labelled as a preview of iMessage', html.includes('Web preview of the iMessage chat') && html.includes('>Preview</span>'));
  const demo = await fetch(`${base}/assets/demo-screen.jpg`);
  check('Demo card picture loads', demo.status === 200 && demo.headers.get('content-type') === 'image/jpeg');
  check('SSRF guard blocks localhost without the test flag', await (async () => {
    delete process.env.ALLOW_PRIVATE_URLS;
    const { readEvent } = await import('../src/event.js');
    try { await readEvent('http://127.0.0.1:1/'); return false; } catch (e) { return /Private/.test(e.message); }
    finally { process.env.ALLOW_PRIVATE_URLS = '1'; }
  })());
} finally {
  app.close();
  linq.close();
  fixture.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
