// Wallet-style card page and vCard for a Hello Tag.

import QRCode from 'qrcode';
import { palette } from './color.js';
import { icon } from './icons.js';
import { START_WORD, smsHref } from './start.js';
import { walletReady } from './wallet.js';
import { expiresAt } from './store.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

const LABEL = {
  linkedin: 'LinkedIn',
  x: 'X',
  instagram: 'Instagram',
  github: 'GitHub',
  website: 'Website',
};

const ICON = {
  linkedin: 'brand-linkedin',
  x: 'brand-x',
  instagram: 'brand-instagram',
  github: 'brand-github',
  website: 'world',
};

const VERB = {
  linkedin: 'Connect on LinkedIn',
  x: 'Follow on X',
  instagram: 'Follow on Instagram',
  github: 'Follow on GitHub',
  website: 'Visit website',
};

export function displayHandle(type, url) {
  try {
    const u = new URL(url);
    const parts = u.pathname.split('/').filter(Boolean);
    if (type === 'linkedin') return parts.join('/');
    if (type === 'x' || type === 'instagram') return `@${parts[0]}`;
    if (type === 'github') return parts[0];
    return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/$/, '')}`;
  } catch {
    return url;
  }
}

// "27 Dec 2026", in the owner's time zone.
export function expiryDay(card) {
  const at = expiresAt(card);
  if (Number.isNaN(at.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: process.env.STATS_TIMEZONE || 'Asia/Tokyo' })
    .format(at);
}

// Shown for a card link that no longer works (expired or deleted).
export function renderGone() {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>Card no longer available · Hello Tag</title>
<style>
  body { margin: 0; min-height: 100svh; display: grid; place-items: center; background: #101418; color: #fff;
         font: 16px/1.5 -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif; text-align: center; }
  main { padding: 32px 24px; max-width: 360px; }
  .ic { font-size: 32px; opacity: .8; }
  h1 { font-size: 22px; margin: 12px 0 6px; }
  p { margin: 0 0 24px; opacity: .75; font-size: 15px; }
  a { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 20px; color: #fff; text-decoration: none;
      font-weight: 600; background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.35); }
</style></head>
<body><main>
  ${icon('tag')}
  <h1>This card is no longer available</h1>
  <p>Hello Tag cards are deleted ${cardTtlDaysText()} after they're made, or sooner if their owner deletes them.</p>
  <a href="/">Make your own card</a>
</main></body></html>`;
}

const cardTtlDaysText = () => {
  const n = Math.max(1, Math.floor(Number(process.env.CARD_TTL_DAYS)) || 7);
  return n === 1 ? '1 day' : `${n} days`;
};

function telemetryLine(telemetry) {
  if (!telemetry?.length) return 'Nebius not connected · rule-based fallback, no AI used';
  return telemetry
    .map((t) => {
      const tps = t.tokensPerSec ? ` · ${t.tokensPerSec} tok/s` : '';
      return `${esc(t.provider)} · ${esc(t.model)} · ${esc(t.step)} ${t.latencyMs} ms${tps}`;
    })
    .join('<br>');
}

const blobs = (pal) =>
  pal.blobs
    .map(
      (c, i) =>
        `<div class="bl b${i + 1}" style="background:${c};animation-duration:${pal.durations[i]}s"></div>`,
    )
    .join('');

export async function renderCardPage(card, publicUrl, phone = process.env.LINQ_PHONE, wallet = walletReady()) {
  const ev = card.event;
  const p = card.profile;
  const pal = palette(ev.theme, ev.brand);
  const cardUrl = `${publicUrl}/p/${card.id}`;
  const title = `${p.name} at ${ev.eventName}`;
  const qrSvg = await QRCode.toString(cardUrl, {
    type: 'svg',
    margin: 0,
    color: { dark: '#111111', light: '#ffffff' },
  });
  const main = p.links[0];
  const rest = p.links.slice(1);

  const vcfUrl = `${cardUrl}/contact.vcf`;
  const sms = smsHref(phone);

  // For people who scanned this card: invite them to make their own.
  const yourTurn = `<div class="yt">
        <h2>Want a card like this?</h2>
        ${sms
          ? `<a class="go tap" href="${esc(sms)}">${icon('message-circle')} Text ${START_WORD} on iMessage</a>
        <a class="web" href="/#try">or try it in your browser</a>`
          : `<a class="go tap" href="/">Make your card</a>`}
      </div>`;

  const mainRow = main
    ? `<a class="main x tap" style="--d:.32s" href="${esc(main.url)}" target="_blank" rel="noopener noreferrer">
        <span class="mi">${icon(ICON[main.type])}<span class="vl">${esc(VERB[main.type])}</span></span><span class="arr" aria-hidden="true">↗</span></a>`
    : '';

  // Secondary links as round icon buttons. "Add to contacts" lives on the back.
  const restIcons = rest.length
    ? `<div class="icons x" style="--d:.4s">${rest
        .map(
          (l) =>
            `<a class="tap" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(LABEL[l.type])}">${icon(ICON[l.type])}</a>`,
        )
        .join('')}</div>`
    : '';

  const backRows = p.links
    .map(
      (l) =>
        `<a class="row tap" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${icon(ICON[l.type])}${esc(LABEL[l.type])}<span class="hd">${esc(displayHandle(l.type, l.url))}</span><span class="arr" aria-hidden="true">↗</span></a>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#000000">
<title>${esc(title)} | Hello Tag</title>
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(p.current ?? ev.eventName)}">
<meta property="og:url" content="${esc(cardUrl)}">
<meta property="og:image" content="${esc(`${cardUrl}/card.png`)}">
<meta property="og:image:width" content="738">
<meta property="og:image:height" content="1400">
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #000; color: #fff; }
  body { min-height: 100svh; display: grid; place-items: center;
         padding: max(16px, env(safe-area-inset-top)) 12px max(16px, env(safe-area-inset-bottom));
         font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; }
  .flip { width: min(400px, 100%); height: min(700px, calc(100svh - 32px)); perspective: 1400px; }
  .inner { position: relative; width: 100%; height: 100%; transform-style: preserve-3d;
           transition: transform .7s cubic-bezier(.3,.7,.2,1); }
  .flip.back .inner { transform: rotateY(180deg); }
  /* One full turn when the page opens, so people see there is a back. Stops once they flip it themselves. */
  .inner { animation: spin 1.1s .35s cubic-bezier(.5,0,.25,1); }
  .flip.spun .inner { animation: none; }
  @keyframes spin { from { transform: rotateY(0); } to { transform: rotateY(360deg); } }
  /* Sideways swipes flip the card; up and down still scroll. */
  .flip { touch-action: pan-y; }
  .flip a { -webkit-user-drag: none; }
  .face { position: absolute; inset: 0; border-radius: 0; overflow: hidden; isolation: isolate;
          backface-visibility: hidden; -webkit-backface-visibility: hidden; background: ${pal.bg};
          padding: 20px 20px 18px; display: flex; flex-direction: column; }
  .face.b { transform: rotateY(180deg); }
  .bl { position: absolute; aspect-ratio: 1; border-radius: 50%; filter: blur(38px); z-index: -1;
        will-change: transform; animation: ease-in-out infinite alternate; }
  .b1 { top: 2%; left: -8%; width: 45%; animation-name: m1; }
  .b2 { bottom: 4%; right: -6%; width: 50%; animation-name: m2; }
  .b3 { top: 42%; left: 30%; width: 34%; animation-name: m3; }
  .b4 { top: 18%; right: -4%; width: 38%; animation-name: m4; }
  @keyframes m1 { to { transform: translate(70%, 55%) scale(1.15); } }
  @keyframes m2 { to { transform: translate(-65%, -70%) scale(1.1); } }
  @keyframes m3 { to { transform: translate(-55%, 45%) scale(.85); } }
  @keyframes m4 { to { transform: translate(-80%, 60%) scale(1.2); } }
  .x { opacity: 0; animation: up .5s cubic-bezier(.2,.8,.2,1) forwards; animation-delay: var(--d, 0s); }
  @keyframes up { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
  a { color: inherit; text-decoration: none; }
  .lb { display: block; font-size: 11px; letter-spacing: .08em; opacity: .65; }
  .vl { display: block; font-size: 15px; margin-top: 2px; }
  .lb.role { font-size: 14px; letter-spacing: .01em; opacity: .8; overflow-wrap: anywhere; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
  .brand { font-size: 15px; font-weight: 600; display: flex; align-items: center; gap: 6px; }
  .ev { text-align: right; min-width: 0; }
  .ev .vl { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 55vw; }
  .name { font-size: clamp(34px, 11vw, 46px); font-weight: 600; line-height: 1.02; margin-top: 3px;
          letter-spacing: -.01em; overflow-wrap: anywhere; }
  .fields { display: flex; gap: 20px; margin-top: 18px; }
  .fields > div:first-child { flex: 1; min-width: 0; }
  .hr { border-top: .5px solid rgba(255,255,255,.3); margin: 18px 0 14px; }
  /* Link rows reach the card's left and right edges, so the tap light does too. */
  .main { display: flex; align-items: center; justify-content: space-between; min-height: 48px;
          margin: 0 -20px; padding: 0 20px; }
  .main .mi { display: flex; align-items: center; gap: 10px; }
  .main .mi .ic { font-size: 20px; }
  .main .vl { font-weight: 600; margin: 0; }
  .arr { font-size: 18px; opacity: .9; }
  .icons { display: flex; gap: 4px; margin-top: 8px; margin-left: -10px; }
  .icons a { width: 44px; height: 44px; display: grid; place-items: center; font-size: 22px;
             border-radius: 50%; }
  .qrbox { margin: auto auto 0; background: #fff; padding: 10px; width: 148px; }
  .qrbox svg { display: block; width: 100%; height: auto; }
  .scan { text-align: center; font-size: 12px; opacity: .7; margin-top: 8px; }
  .info { position: absolute; right: 12px; bottom: 12px; width: 44px; height: 44px; border: 0;
          border-radius: 50%; background: none; color: #fff; display: grid; place-items: center; cursor: pointer; }
  .info span { width: 22px; height: 22px; border-radius: 50%; border: 1.5px solid rgba(255,255,255,.8);
               font: 600 13px/19px Georgia, serif; text-align: center; font-style: italic; }
  .done { align-self: flex-end; border: 0; border-radius: 10px; background: none; color: #fff;
          font-family: inherit; font-size: 15px; font-weight: 600;
          min-height: 44px; padding: 0 10px; margin-right: -10px; cursor: pointer; }
  .row { display: flex; align-items: center; gap: 12px; min-height: 48px; font-size: 15px;
         margin: 0 -20px; padding: 0 20px;
         background: linear-gradient(rgba(255,255,255,.22), rgba(255,255,255,.22))
                     center bottom / calc(100% - 40px) .5px no-repeat; }
  .ic { flex: none; }
  .row .ic { font-size: 20px; }
  .brand .ic, .add .ic { font-size: 18px; }
  .add.wallet { margin-top: 10px; }
  .add[hidden] { display: none; }
  .row .hd { margin-left: auto; padding-left: 12px; min-width: 0; text-align: right; overflow-wrap: anywhere; opacity: .7; font-size: 13px; }
  .row .arr { margin-left: 12px; }
  .add { margin-top: 22px; background: rgba(255,255,255,.12); color: #fff;
         border: 1px solid rgba(255,255,255,.35); font-weight: 600; font-size: 15px;
         min-height: 48px; display: flex; align-items: center; justify-content: center; gap: 8px; }

  /* Tap light: a soft glow that grows from the touch point and fades. */
  .tap { position: relative; overflow: hidden; isolation: isolate; -webkit-tap-highlight-color: transparent; }
  .info.tap { position: absolute; }
  .tap::after {
    content: ''; position: absolute; left: var(--rx, 50%); top: var(--ry, 50%); z-index: -1;
    width: 200%; aspect-ratio: 1; border-radius: 50%; pointer-events: none;
    background: radial-gradient(circle,
      rgba(255,255,255,.28) 0%, rgba(255,255,255,.18) 30%,
      rgba(255,255,255,.08) 52%, rgba(255,255,255,0) 70%);
    transform: translate(-50%, -50%) scale(0); opacity: 0;
  }
  /* Long rows: an oval glow that spills softly past the top and bottom edges. */
  .main.tap, .row.tap { overflow: visible; }
  .main.tap::after, .row.tap::after {
    width: 170%; height: 320%; aspect-ratio: auto;
    background: radial-gradient(ellipse closest-side,
      rgba(255,255,255,.26) 0%, rgba(255,255,255,.16) 35%,
      rgba(255,255,255,.06) 70%, rgba(255,255,255,0) 100%);
  }
  .rip::after { animation: rip 1.1s cubic-bezier(.25,.6,.3,1); }
  @keyframes rip {
    0%   { transform: translate(-50%, -50%) scale(.15); opacity: 0; }
    18%  { opacity: 1; }
    55%  { opacity: .85; }
    100% { transform: translate(-50%, -50%) scale(1.25); opacity: 0; }
  }
  .foot { margin-top: 14px; font: 9px/1.5 ui-monospace, SFMono-Regular, monospace; opacity: .5; }
  .yt { margin-top: auto; padding-top: 18px; border-top: .5px solid rgba(255,255,255,.3); }
  .yt h2 { font-size: 16px; font-weight: 600; line-height: 1.2; margin: 0 0 12px; }
  .yt .go { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px;
            background: rgba(255,255,255,.12); color: #fff; border: 1px solid rgba(255,255,255,.35);
            font-weight: 600; font-size: 14px; transition: background .15s, border-color .15s, box-shadow .15s; }
  /* Pressed: brighter glass. */
  .yt .go:active { background: rgba(255,255,255,.3); border-color: rgba(255,255,255,.6);
                   box-shadow: inset 0 1px 0 rgba(255,255,255,.35); }
  .yt .go .ic { font-size: 17px; }
  .yt .web { display: block; text-align: center; font-size: 13px; opacity: .75; margin-top: 10px;
             text-decoration: underline; text-underline-offset: 3px; }
  @media (prefers-reduced-motion: reduce) {
    .bl { animation: none; }
    .x { animation-duration: .01s; animation-delay: 0s; }
    .inner { transition: none; animation: none; }
    .rip::after { animation: none; }
  }
</style>
</head>
<body>
<main class="flip" id="flip">
  <div class="inner">
    <section class="face f" aria-label="Name tag">
      ${blobs(pal)}
      <div class="top x">
        <div class="brand">${icon('tag')}Hello Tag</div>
        <div class="ev"><span class="lb">EVENT</span><span class="vl">${esc(ev.eventName)}</span></div>
      </div>
      <div class="x" style="--d:.08s;margin-top:28px">${
        ev.kind && ev.kind !== 'social' && p.role
          ? `<span class="lb role">${esc(p.role)}</span>`
          : `<span class="lb">HELLO, I'M</span>`
      }<h1 class="name">${esc(p.name)}</h1></div>
      ${
        p.current
          ? `<div class="fields x" style="--d:.18s"><div><span class="lb">WORKING ON</span><span class="vl">${esc(p.current)}</span></div></div>`
          : ''
      }
      ${main ? '<div class="hr x" style="--d:.26s"></div>' : ''}
      ${mainRow}
      ${restIcons}
      <div class="qrbox x" style="--d:.48s" role="img" aria-label="QR code for this card">${qrSvg}</div>
      <div class="scan x" style="--d:.5s">Scan to save my card</div>
      <button class="info tap" type="button" aria-label="Show all links and details" onclick="flipCard(true)"><span>i</span></button>
    </section>
    <section class="face b" aria-label="All links">
      ${blobs(pal)}
      <button class="done tap" type="button" onclick="flipCard(false)">Done</button>
      <span class="lb" style="margin-top:6px">ALL LINKS</span>
      <div style="margin-top:6px">${backRows || '<p style="opacity:.7">No links shared.</p>'}</div>
      <a class="add tap" href="${esc(vcfUrl)}">${icon('address-book')}Add to contacts</a>
      ${wallet ? `<a class="add wallet tap" hidden href="${esc(cardUrl)}/card.pkpass">${icon('wallet')}Add to Apple Wallet</a>` : ''}
      ${yourTurn}
      <div class="foot">${expiryDay(card) ? `This card is deleted on ${esc(expiryDay(card))}.<br>` : ''}Made with <a href="/" style="color:inherit">Hello Tag</a> · <a href="/privacy" style="color:inherit">Privacy</a><br>${telemetryLine(card.telemetry)}</div>
    </section>
  </div>
</main>
<script>
  // iPhone Safari shows :active (the pressed look) only when a touch listener exists.
  document.addEventListener('touchstart', () => {}, { passive: true });
  const flip = document.getElementById('flip');
  // Wallet passes open only on Apple devices.
  const wl = document.querySelector('.wallet');
  if (wl && /iPhone|iPad|Macintosh/.test(navigator.userAgent)) wl.hidden = false;
  function flipCard(back) {
    flip.classList.add('spun');
    flip.classList.toggle('back', back);
  }
  // Swipe left or right to turn the card over.
  let sx = null, sy = 0, swiped = false;
  flip.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    sx = e.clientX; sy = e.clientY; swiped = false;
  });
  flip.addEventListener('pointerup', (e) => {
    if (sx === null) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    sx = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swiped = true;
      flipCard(!flip.classList.contains('back'));
    }
  });
  flip.addEventListener('pointercancel', () => { sx = null; });
  // Dragging a link would cancel the swipe, so links can't be dragged off the card.
  flip.addEventListener('dragstart', (e) => e.preventDefault());
  // A swipe that starts on a link turns the card without opening the link.
  flip.addEventListener('click', (e) => {
    if (swiped) { e.preventDefault(); e.stopPropagation(); swiped = false; }
  }, true);
  // Soft light that grows from where the finger touched (center for keyboard).
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.tap');
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--rx', (e.clientX - r.left) + 'px');
    el.style.setProperty('--ry', (e.clientY - r.top) + 'px');
    el.classList.remove('rip');
    void el.offsetWidth;
    el.classList.add('rip');
  });
  document.addEventListener('animationend', (e) => {
    if (e.animationName === 'rip') e.target.classList.remove('rip');
  });
</script>
</body>
</html>`;
}

// vCard 3.0 so "Add to contacts" works on iPhone without an app.
export function renderVCard(card) {
  const v = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (c) => `\\${c}`);
  const p = card.profile;
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${v(p.name)}`,
    `N:;${v(p.name)};;;`,
  ];
  if (p.role) lines.push(`TITLE:${v(p.role)}`);
  const note = [p.current && `Working on ${p.current}.`, `Met at ${card.event.eventName} (via Hello Tag).`];
  lines.push(`NOTE:${v(note.filter(Boolean).join(' '))}`);
  for (const l of p.links) lines.push(`URL;TYPE=${LABEL[l.type]}:${l.url}`);
  lines.push('END:VCARD');
  return `${lines.join('\r\n')}\r\n`;
}
