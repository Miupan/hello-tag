import http from 'node:http';
import { pathToFileURL } from 'node:url';
import QRCode from 'qrcode';
import { getCard } from './store.js';
import { renderCardPage, renderVCard } from './card.js';
import { renderCompanion } from './companion.js';
import { converseWeb, acceptLinqEvent } from './inbox.js';
import { verifyWebhook } from './linq.js';
import { recentTurns } from './turns.js';

function send(res, status, type, body, extra = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...extra });
  res.end(body);
}

const json = (res, status, obj) =>
  send(res, status, 'application/json; charset=utf-8', JSON.stringify(obj));

async function readRaw(req, limit) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > limit) throw Object.assign(new Error('Body too large'), { status: 413 });
  }
  return raw;
}

const readJson = async (req) => {
  const raw = await readRaw(req, 10_000);
  return raw ? JSON.parse(raw) : {};
};

export function createApp({ publicUrl, onBackgroundJob = () => {} }) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = url.pathname;

      if (req.method === 'GET' && path === '/api/health') {
        return json(res, 200, { ok: true });
      }

      // Linq inbound messages. Verify, answer fast, reply in the background.
      if (req.method === 'POST' && path === '/webhooks/linq') {
        const raw = await readRaw(req, 1_000_000);
        if (!verifyWebhook(raw, req.headers, process.env.LINQ_WEBHOOK_SECRET)) {
          return json(res, 401, { error: 'Bad signature' });
        }
        const result = acceptLinqEvent(JSON.parse(raw), publicUrl());
        if (result.done) onBackgroundJob(result.done);
        return json(res, 200, { ok: true });
      }

      // Web tester for judges without an iPhone. Same brain as iMessage.
      if (req.method === 'POST' && path === '/api/brain') {
        const body = await readJson(req);
        const browserId = String(body.from || 'anon').slice(0, 64);
        const out = await converseWeb(browserId, body.text, publicUrl());
        return json(res, 200, out);
      }

      // Redacted mirror of the last 5 turns.
      if (req.method === 'GET' && path === '/api/turns') {
        return json(res, 200, { turns: recentTurns() });
      }

      const m = path.match(/^\/p\/([\w-]+)(\/qr\.png|\/contact\.vcf)?$/);
      if (req.method === 'GET' && m) {
        const card = getCard(m[1]);
        if (!card) return send(res, 404, 'text/plain', 'Not found');

        if (m[2] === '/qr.png') {
          const png = await QRCode.toBuffer(`${publicUrl()}/p/${card.id}`, { width: 480, margin: 2 });
          return send(res, 200, 'image/png', png);
        }
        if (m[2] === '/contact.vcf') {
          const safe = card.profile.name.replace(/[^\w.-]+/g, '-').slice(0, 40) || 'contact';
          return send(res, 200, 'text/vcard; charset=utf-8', renderVCard(card), {
            'Content-Disposition': `inline; filename="${safe}.vcf"`,
          });
        }
        return send(res, 200, 'text/html; charset=utf-8', await renderCardPage(card, publicUrl()));
      }

      if (req.method === 'GET' && path === '/') {
        return send(res, 200, 'text/html; charset=utf-8', renderCompanion({ phone: process.env.LINQ_PHONE }));
      }

      return send(res, 404, 'text/plain', 'Not found');
    } catch (err) {
      if (err.status === 413) return json(res, 413, { error: 'Too large' });
      if (err instanceof SyntaxError) return json(res, 400, { error: 'Bad JSON' });
      console.error(err);
      return json(res, 500, { error: 'Something went wrong' });
    }
  });
}

// Run directly: node src/server.js
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT || 3000);
  const app = createApp({
    publicUrl: () => process.env.PUBLIC_URL || `http://localhost:${port}`,
  });
  app.listen(port, () => console.log(`Hello Tag on http://localhost:${port}`));
  if (process.env.LINQ_API_KEY && !process.env.HASH_SECRET) {
    console.warn('Set HASH_SECRET before going live: it protects hashed phone numbers.');
  }
}
