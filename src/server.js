import http from 'node:http';
import { pathToFileURL } from 'node:url';
import QRCode from 'qrcode';
import { cardImage } from './cardimage.js';
import { getCard, purgeExpiredCards } from './store.js';
import { renderCardPage, renderVCard, renderGone } from './card.js';
import { walletReady, walletPass } from './wallet.js';
import { renderCompanion } from './companion.js';
import { adminEnabled, adminAuthorized, renderAdmin } from './admin.js';
import { renderTerms, renderPrivacy } from './legal.js';
import { converseWeb, acceptLinqEvent } from './inbox.js';
import { verifyWebhook } from './linq.js';
import { recentTurns } from './turns.js';
import { nebiusCheck } from './nebius.js';
import { allow, perMinute, clientAddress, SLOW_DOWN } from './limits.js';
import { readFileSync } from 'node:fs';

const DEMO_SCREEN = readFileSync(new URL('../assets/demo-screen.jpg', import.meta.url));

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
      // HEAD asks "is this page there?" (link checkers, preview and screenshot bots). Answer it like
      // GET; Node sends the headers without the body.
      const method = req.method === 'HEAD' ? 'GET' : req.method;

      // Also says whether the setup is complete (no secret values, only yes/no).
      if (method === 'GET' && path === '/api/health') {
        return json(res, 200, {
          ok: true,
          publicUrl: publicUrl(),
          persistentStorage: Boolean(process.env.DATA_DIR),
          hashSecretSet: Boolean(process.env.HASH_SECRET),
          linqReady: Boolean(process.env.LINQ_API_KEY && process.env.LINQ_WEBHOOK_SECRET),
          nebiusReady: Boolean(process.env.NEBIUS_API_KEY && process.env.NEBIUS_MODEL_ID),
          ...(url.searchParams.get('deep') === '1' ? { nebius: await nebiusCheck() } : {}),
        });
      }

      // Linq inbound messages. Verify, answer fast, reply in the background.
      if (method === 'POST' && path === '/webhooks/linq') {
        const raw = await readRaw(req, 1_000_000);
        if (!verifyWebhook(raw, req.headers, process.env.LINQ_WEBHOOK_SECRET)) {
          return json(res, 401, { error: 'Bad signature' });
        }
        const result = acceptLinqEvent(JSON.parse(raw), publicUrl());
        if (result.done) onBackgroundJob(result.done);
        return json(res, 200, { ok: true });
      }

      // Web tester for judges without an iPhone. Same brain as iMessage.
      if (method === 'POST' && path === '/api/brain') {
        const body = await readJson(req);
        const browserId = String(body.from || 'anon').slice(0, 64);
        // Limit by network address and by browser, so neither can flood the bot.
        const okAddr = allow(`addr:${clientAddress(req)}`, perMinute(), 60_000);
        const okBrowser = okAddr && allow(`web:${browserId}`, perMinute(), 60_000);
        if (!okAddr || !okBrowser) return json(res, 429, { replies: [SLOW_DOWN] });
        const out = await converseWeb(browserId, body.text, publicUrl());
        return json(res, 200, out);
      }

      // Redacted mirror of the last 5 turns.
      if (method === 'GET' && path === '/api/turns') {
        return json(res, 200, { turns: recentTurns() });
      }

      const m = path.match(/^\/p\/([\w-]+)(\/qr\.png|\/card\.png|\/contact\.vcf|\/card\.pkpass)?$/);
      if (method === 'GET' && m) {
        const card = getCard(m[1]);
        if (!card) {
          if (m[2]) return send(res, 404, 'text/plain', 'Not found');
          return send(res, 404, 'text/html; charset=utf-8', renderGone(), { 'Cache-Control': 'no-store' });
        }

        if (m[2] === '/qr.png') {
          const png = await QRCode.toBuffer(`${publicUrl()}/p/${card.id}`, { width: 480, margin: 2 });
          return send(res, 200, 'image/png', png);
        }
        if (m[2] === '/card.png') {
          try {
            return send(res, 200, 'image/png', await cardImage(card, publicUrl()), {
              'Cache-Control': 'public, max-age=86400',
            });
          } catch (err) {
            // If the browser can't start, still send something scannable.
            console.error('[card image]', err.message);
            const png = await QRCode.toBuffer(`${publicUrl()}/p/${card.id}`, { width: 480, margin: 2 });
            return send(res, 200, 'image/png', png, { 'Cache-Control': 'no-store' });
          }
        }
        if (m[2] === '/card.pkpass') {
          if (!walletReady()) return send(res, 404, 'text/plain', 'Not found');
          const safe = card.profile.name.replace(/[^\w.-]+/g, '-').slice(0, 40) || 'card';
          return send(res, 200, 'application/vnd.apple.pkpass', walletPass(card, publicUrl()), {
            'Content-Disposition': `attachment; filename="${safe}.pkpass"`,
            'Cache-Control': 'no-store',
          });
        }
        if (m[2] === '/contact.vcf') {
          const safe = card.profile.name.replace(/[^\w.-]+/g, '-').slice(0, 40) || 'contact';
          return send(res, 200, 'text/vcard; charset=utf-8', renderVCard(card), {
            'Content-Disposition': `inline; filename="${safe}.vcf"`,
          });
        }
        return send(res, 200, 'text/html; charset=utf-8', await renderCardPage(card, publicUrl()));
      }

      if (method === 'GET' && path === '/') {
        return send(res, 200, 'text/html; charset=utf-8', renderCompanion({ phone: process.env.LINQ_PHONE, publicUrl: publicUrl(), msProjectId: process.env.MS_PROJECT_ID }));
      }

      if (method === 'GET' && (path === '/terms' || path === '/privacy')) {
        return send(res, 200, 'text/html; charset=utf-8', path === '/terms' ? renderTerms() : renderPrivacy(), {
          'Cache-Control': 'public, max-age=300',
        });
      }

      // The owner's numbers. Hidden unless ADMIN_PASSWORD is set; wrong guesses are rate-limited.
      if (method === 'GET' && path === '/admin') {
        if (!adminEnabled()) return send(res, 404, 'text/plain', 'Not found');
        const noStore = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
        if (!adminAuthorized(req)) {
          if (!allow(`admin:${clientAddress(req)}`, 10, 60_000)) return send(res, 429, 'text/plain', 'Too many tries. Wait a minute.', noStore);
          return send(res, 401, 'text/plain', 'Password needed', { ...noStore, 'WWW-Authenticate': 'Basic realm="Hello Tag numbers", charset="UTF-8"' });
        }
        return send(res, 200, 'text/html; charset=utf-8', renderAdmin(), noStore);
      }

      // The one picture on the landing page: a demo card with made-up details.
      if (method === 'GET' && path === '/assets/demo-screen.jpg') {
        return send(res, 200, 'image/jpeg', DEMO_SCREEN, { 'Cache-Control': 'public, max-age=86400' });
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
    // PUBLIC_URL wins; on Railway fall back to the domain it provides.
    publicUrl: () =>
      (process.env.PUBLIC_URL ||
        (process.env.RAILWAY_PUBLIC_DOMAIN && `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`) ||
        `http://localhost:${port}`).replace(/\/$/, ''),
  });
  app.listen(port, () => console.log(`Hello Tag on http://localhost:${port}`));
  // Delete cards past their time now and every hour.
  const purge = () => {
    try {
      const n = purgeExpiredCards();
      if (n) console.log(`[cards] deleted ${n} expired card(s)`);
    } catch (err) {
      console.error('[cards] purge failed:', err.message);
    }
  };
  purge();
  setInterval(purge, 3_600_000).unref();
  if (process.env.LINQ_API_KEY && !process.env.HASH_SECRET) {
    console.warn('Set HASH_SECRET before going live: it protects hashed phone numbers.');
  }
}
