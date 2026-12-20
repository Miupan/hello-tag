// The owner's numbers page at /admin. Off unless ADMIN_PASSWORD is set;
// the browser asks for it (HTTP Basic auth, any user name).

import { timingSafeEqual, createHash } from 'node:crypto';
import { stats } from './store.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

export const adminEnabled = () => Boolean(process.env.ADMIN_PASSWORD);

// Compare hashes so the check takes the same time whatever was typed.
export function adminAuthorized(req) {
  const want = process.env.ADMIN_PASSWORD;
  if (!want) return false;
  const m = String(req.headers.authorization ?? '').match(/^Basic\s+(.+)$/i);
  if (!m) return false;
  const decoded = Buffer.from(m[1], 'base64').toString('utf8');
  const given = decoded.slice(decoded.indexOf(':') + 1);
  const h = (v) => createHash('sha256').update(v).digest();
  return timingSafeEqual(h(given), h(want));
}

const CHANNELS = [
  ['linq', 'iMessage'],
  ['web', 'Web'],
];

function when(iso) {
  if (!iso) return '–';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: process.env.STATS_TIMEZONE || 'Asia/Tokyo',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
}

export function renderAdmin() {
  const s = stats(7);
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  const tile = (label, total, by) => `
    <div class="tile"><div class="lb">${esc(label)}</div><div class="big">${total}</div>
      <div class="by">${CHANNELS.map(([k, name]) => `${name} ${by[k] ?? 0}`).join(' · ')}</div></div>`;
  const max = Math.max(1, ...s.daily.map((d) => sum(d.people)));
  const rows = s.daily
    .map((d) => {
      const n = sum(d.people);
      return `<tr><td>${esc(d.day)}</td>
        <td><div class="bar"><span style="width:${Math.round((n / max) * 100)}%"></span></div></td>
        <td class="num">${n}</td><td class="num">${d.people.linq ?? 0}</td><td class="num">${d.people.web ?? 0}</td>
        <td class="num">${d.cards}</td></tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Hello Tag · numbers</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #07120f; color: #f5f5f7; line-height: 1.45;
         font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; }
  main { max-width: 640px; margin: 0 auto; padding: 28px 20px 48px; }
  h1 { font-size: 24px; margin: 0 0 4px; }
  .sub { font-size: 13px; opacity: .6; margin: 0 0 24px; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; }
  .tile { border: 1px solid rgba(255,255,255,.16); padding: 14px; }
  .lb { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; opacity: .6; }
  .big { font-size: 34px; font-weight: 700; margin: 4px 0; font-variant-numeric: tabular-nums; }
  .by { font-size: 13px; opacity: .7; }
  h2 { font-size: 12px; letter-spacing: .1em; text-transform: uppercase; opacity: .6; font-weight: 500; margin: 32px 0 10px; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th, td { text-align: left; padding: 8px 6px; border-bottom: 1px solid rgba(255,255,255,.12); }
  th { font-weight: 500; opacity: .6; font-size: 12px; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .bar { height: 8px; background: rgba(255,255,255,.08); min-width: 60px; }
  .bar span { display: block; height: 100%; background: #2fbf8f; }
  .note { font-size: 13px; opacity: .6; margin-top: 24px; }
</style>
</head>
<body>
<main>
  <h1>Hello Tag · numbers</h1>
  <p class="sub">Today is ${esc(s.today)} · last message ${esc(when(s.lastAt))}</p>
  <div class="tiles">
    ${tile('People, all time', sum(s.people), s.people)}
    ${tile('People today', sum(s.peopleToday), s.peopleToday)}
    ${tile('Cards made', s.cardsTotal, s.cards)}
  </div>

  <h2>Last 7 days</h2>
  <table>
    <tr><th>Day</th><th>People</th><th class="num">All</th><th class="num">iMessage</th><th class="num">Web</th><th class="num">Cards</th></tr>
    ${rows}
  </table>

  <p class="note">A person is one phone number (iMessage) or one browser (Web), counted by a hashed id.
  You and other testers are counted too. People are counted since ${esc(when(s.countingSince))};
  cards are counted since launch${s.cards.unknown ? ` (${s.cards.unknown} older cards have no channel)` : ''}.
  ${s.messages} messages in all.</p>
</main>
</body>
</html>`;
}
