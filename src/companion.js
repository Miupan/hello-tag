// Public companion page: one-tap iMessage button, web tester for judges
// without an iPhone, and a live redacted mirror of the last 5 turns.

import { START_WORD, smsHref, prettyPhone } from './start.js';
import { icon } from './icons.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

const TITLE = 'Hello Tag: a profile card for every event, by text';
const DESCRIPTION =
  "Send an event link. Hello Tag makes a card that fits the event: your role, what you're working on, and the right links. Share it with one scan.";

export function renderCompanion({ phone, publicUrl = '', msProjectId = '' }) {
  // Merry Shipmas counts page visits with its /u.js snippet (a random browser id, nothing else).
  const visitCounter = /^[\w-]{1,80}$/.test(msProjectId ?? '')
    ? `<script src="https://app.merryshipmas.com/u.js" data-project="${msProjectId}" async></script>`
    : '';
  const e164 = /^\+[1-9]\d{6,14}$/.test(phone ?? '') ? phone : null;
  const sms = smsHref(e164);
  const number = e164 ? `<p class="note num">or text ${START_WORD} to <span>${esc(prettyPhone(e164))}</span></p>` : '';
  const consent = `<p class="note legal">By texting ${START_WORD}, you agree to our <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a>.</p>`;
  const button = sms ? `<a class="cta tap" href="${esc(sms)}">${icon('message-circle')} Text ${START_WORD} on iMessage</a>` : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#07120f">
<title>${esc(TITLE)}</title>
<meta name="description" content="${esc(DESCRIPTION)}">
<meta property="og:title" content="Hello Tag">
<meta property="og:description" content="${esc(DESCRIPTION)}">
<meta property="og:image" content="${esc(`${publicUrl}/assets/demo-screen.jpg`)}">
<style>
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  @media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }
  html, body { margin: 0; background: #07120f; color: #f5f5f7; }
  body { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; line-height: 1.45;
         -webkit-font-smoothing: antialiased; }
  main { max-width: 560px; margin: 0 auto; position: relative; isolation: isolate; overflow: hidden;
         padding: 0 max(20px, env(safe-area-inset-right)) max(40px, env(safe-area-inset-bottom)) max(20px, env(safe-area-inset-left)); }
  .bl { position: absolute; border-radius: 50%; filter: blur(60px); z-index: -1; opacity: .75; pointer-events: none; }
  .ic { width: 1em; height: 1em; flex: none; }
  .top { display: flex; align-items: center; justify-content: space-between; font-size: 15px; font-weight: 600;
         padding: max(22px, env(safe-area-inset-top)) 0 0; }
  .top .brand { display: flex; gap: 7px; align-items: center; }
  .top .brand .ic { font-size: 18px; }
  h1 { font-size: 42px; line-height: 1.02; letter-spacing: -.025em; margin: 34px 0 0; font-weight: 700; }
  .lead { font-size: 17px; opacity: .78; margin: 14px 0 0; }

  .stage { position: relative; display: flex; justify-content: center; margin: 30px 0 26px; }
  .iphone { position: relative; width: 236px; padding: 9px; border-radius: 46px; background: #0b0b0c;
            box-shadow: 0 0 0 1.5px #3a3a3c, 0 0 0 3px #161618, 0 40px 80px rgba(0,0,0,.6); }
  .iphone .screen { border-radius: 37px; overflow: hidden; aspect-ratio: 393 / 852; background: #000; }
  .iphone .screen img { display: block; width: 100%; height: 100%; object-fit: cover; }
  .iphone .island { position: absolute; top: 19px; left: 50%; transform: translateX(-50%); width: 70px; height: 21px;
                    border-radius: 12px; background: #000; }
  .iphone .btn { position: absolute; width: 3px; background: #2a2a2c; border-radius: 2px; }

  .tap { position: relative; overflow: hidden; -webkit-tap-highlight-color: transparent; }
  .tap::after { content: ""; position: absolute; left: var(--rx, 50%); top: var(--ry, 50%); width: 200%; aspect-ratio: 1;
                border-radius: 50%; pointer-events: none; opacity: 0; transform: translate(-50%, -50%) scale(.15);
                background: radial-gradient(circle, rgba(0,0,0,.16), rgba(0,0,0,.08) 40%, transparent 70%); }
  .rip::after { animation: rip 1.1s cubic-bezier(.25,.6,.3,1); }
  @keyframes rip { 0% { opacity: 0; transform: translate(-50%, -50%) scale(.15); } 18% { opacity: 1; }
                   55% { opacity: .85; } 100% { opacity: 0; transform: translate(-50%, -50%) scale(1.25); } }
  .cta { display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 56px;
         background: #fff; color: #000; font-size: 17px; font-weight: 600; text-decoration: none; }
  .cta .ic { font-size: 22px; }
  .note { font-size: 13px; opacity: .55; margin: 10px 0 0; text-align: center; }
  /* The START button stays at the bottom of the screen while you scroll. */
  .dock { position: fixed; left: 0; right: 0; bottom: 0; z-index: 10; pointer-events: none;
          padding: 28px max(20px, env(safe-area-inset-right)) max(14px, env(safe-area-inset-bottom)) max(20px, env(safe-area-inset-left));
          background: linear-gradient(to top, rgba(7,18,15,.96) 55%, rgba(7,18,15,0)); transition: opacity .2s, transform .2s; }
  .dock > * { max-width: 520px; margin: 0 auto; pointer-events: auto; }
  .dock .note { margin-top: 8px; }
  .dock .note + .note { margin-top: 2px; }
  .note.num span { opacity: 1; font-weight: 600; user-select: all; -webkit-user-select: all; }
  .note.legal { font-size: 11.5px; }
  .note a { color: inherit; }
  .desk { display: none; }
  .dock.away { opacity: 0; transform: translateY(12px); }
  .dock.away > * { pointer-events: none; }
  main.docked { padding-bottom: 170px; }

  .sec { font-size: 12px; letter-spacing: .1em; opacity: .55; font-weight: 500; margin: 44px 0 14px; text-transform: uppercase; }
  .steps { margin: 0; padding: 0; list-style: none; border-top: 1px solid rgba(255,255,255,.14); }
  .step { display: grid; grid-template-columns: 40px 1fr; gap: 14px; padding: 16px 0; border-bottom: 1px solid rgba(255,255,255,.14); }
  .step .num { width: 40px; height: 40px; display: grid; place-items: center; border: 1px solid rgba(255,255,255,.3); font-size: 20px; }
  .step b { display: block; font-size: 16px; }
  .step span { font-size: 14px; opacity: .65; }

  .chat { border: 1px solid rgba(255,255,255,.16); background: rgba(0,0,0,.35);
          -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); }
  .chat .hd { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-bottom: 1px solid rgba(255,255,255,.1);
              font-size: 14px; font-weight: 600; }
  .chat .av { width: 28px; height: 28px; display: grid; place-items: center; background: #fff; color: #000; font-size: 16px; }
  .chat .hd small { display: block; font-weight: 400; opacity: .55; font-size: 12px; }
  .chat .hd .tagp { margin-left: auto; font-size: 11px; letter-spacing: .08em; text-transform: uppercase; font-weight: 600;
                    padding: 3px 8px; border-radius: 999px; border: 1px solid rgba(255,255,255,.25); opacity: .8; }
  .lede { font-size: 14px; opacity: .7; margin: -4px 0 14px; }
  .log { padding: 14px; display: flex; flex-direction: column; gap: 6px; min-height: 150px; max-height: 460px; overflow-y: auto; }
  .log > * { flex: none; }
  .hint { align-self: center; font-size: 12px; opacity: .45; margin: auto 0; }
  .b { max-width: 82%; padding: 8px 12px; border-radius: 18px; font-size: 15px; line-height: 1.35;
       white-space: pre-wrap; overflow-wrap: anywhere; }
  .me { align-self: flex-end; background: #0a84ff; border-bottom-right-radius: 6px; }
  .bot { align-self: flex-start; background: #2c2c2e; border-bottom-left-radius: 6px; }
  .bot a { color: #64d2ff; text-decoration: none; }
  .b.img { padding: 0; background: none; overflow: hidden; border-radius: 14px; width: 160px; }
  .b.img img { display: block; width: 100%; }
  form { display: flex; gap: 8px; padding: 10px; border-top: 1px solid rgba(255,255,255,.1); }
  input { flex: 1; min-width: 0; min-height: 40px; background: #1c1c1e; color: #fff; border: 1px solid rgba(255,255,255,.14);
          border-radius: 20px; padding: 0 14px; font-size: 16px; font-family: inherit; }
  .send { width: 40px; height: 40px; border-radius: 50%; border: 0; background: #0a84ff; color: #fff;
          display: grid; place-items: center; font-size: 20px; cursor: pointer; }
  .err { color: #ff6961; font-size: 13px; margin: 0; padding: 0 14px; min-height: 0; }
  .err:not(:empty) { padding-bottom: 10px; }

  .turns { display: grid; gap: 10px; }
  .turn { border: 1px solid rgba(255,255,255,.12); padding: 12px; display: flex; flex-direction: column; gap: 6px; }
  .turn .meta { font: 11px ui-monospace, SFMono-Regular, monospace; opacity: .5; }
  .turn .b { font-size: 14px; max-width: 92%; }
  .empty { font-size: 13px; opacity: .55; margin: 0; }
  footer { margin-top: 44px; padding-top: 18px; border-top: 1px solid rgba(255,255,255,.14); font-size: 12px; opacity: .55;
           display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
  footer a { color: inherit; }
  @media (prefers-reduced-motion: reduce) { .rip::after { animation: none; } }

  /* Computers and tablets in landscape: two columns, no pinned bar, and a link down to the web version. */
  /* Wallet and 7 days. Phone: two tiles above How it works. Desktop: an animated section below the demo. */
  .feat { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 36px; }
  .ft { border: 1px solid rgba(255,255,255,.14); padding: 14px; background: rgba(255,255,255,.04); }
  .ft .ic { font-size: 20px; opacity: .9; }
  .ft b { display: block; font-size: 15px; margin-top: 8px; }
  .ft span { display: block; font-size: 13px; opacity: .65; }
  .wa { display: none; }
  .wa .w { display: inline-block; opacity: 0; transform: translateY(.5em); }
  .wa.in .w { animation: waUp .6s cubic-bezier(.2,.8,.2,1) forwards; animation-delay: calc(var(--i) * .12s); }
  .wa .big { font-size: 64px; line-height: 1.02; font-weight: 700; letter-spacing: -.025em; margin: 0; }
  .wa .sub { font-size: 19px; opacity: 0; margin: 14px 0 0; max-width: 26em; }
  .wa.in .sub { animation: waFade .6s ease .7s forwards; }
  .wa .slot { height: 250px; position: relative; display: flex; justify-content: center; overflow: hidden; }
  .wa .pass { position: absolute; top: 0; width: 240px; border-radius: 14px; padding: 13px 15px 15px; color: #fff; background: #1f6f5d;
              box-shadow: 0 10px 30px rgba(0,0,0,.45); font-size: 10px; opacity: 0; transform: translateY(-200px) rotate(-4deg); }
  .wa.in .pass { animation: waDrop 1.1s cubic-bezier(.3,.7,.2,1) 1s forwards; }
  .wa .pass .hd { display: flex; justify-content: space-between; align-items: center; font-weight: 600; font-size: 12px; }
  .wa .pass .hd small { display: block; font-size: 7px; opacity: .7; font-weight: 500; letter-spacing: .08em; text-align: right; }
  .wa .pass .lb { margin-top: 12px; font-size: 7px; letter-spacing: .08em; opacity: .75; }
  .wa .pass .nm { font-size: 22px; font-weight: 600; letter-spacing: -.01em; }
  .wa .pass .qr { width: 70px; height: 70px; margin: 12px auto 0; background: #fff; padding: 6px; border-radius: 4px; }
  .wa .pass .qr i { display: block; width: 100%; height: 100%; background: conic-gradient(#000 25%, #fff 0 50%, #000 0 75%, #fff 0) 0 0 / 8px 8px; }
  .wa .pocket { position: absolute; bottom: 0; width: 290px; height: 130px; border-radius: 18px 18px 22px 22px; z-index: 2;
                background: linear-gradient(#1d2a27, #121a18); border: 1px solid rgba(255,255,255,.12); display: grid; place-items: center; }
  .wa .pocket::before { content: ''; position: absolute; top: 10px; left: 16px; right: 16px; height: 1px; background: rgba(255,255,255,.12); }
  .wa .pocket span { font-size: 12px; opacity: .6; display: flex; gap: 6px; align-items: center; }
  @keyframes waUp { to { opacity: 1; transform: none; } }
  @keyframes waFade { to { opacity: .75; } }
  @keyframes waDrop { 0% { opacity: 0; transform: translateY(-200px) rotate(-4deg); } 20% { opacity: 1; } 100% { opacity: 1; transform: translateY(6px) rotate(0); } }
  @media (prefers-reduced-motion: reduce) {
    .wa .w, .wa .sub { opacity: 1 !important; transform: none !important; animation: none !important; }
    .wa .pass { opacity: 1 !important; transform: translateY(6px) !important; animation: none !important; }
  }

  @media (min-width: 960px) {
    .feat { display: none; }
    .wa { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 72px; align-items: center; margin-top: 88px; }
    /* Let the soft background spread past the content; the page itself clips it. */
    html, body { overflow-x: hidden; }
    main { max-width: 1120px; padding: 0 40px 56px; overflow: visible; }
    main.docked { padding-bottom: 56px; }
    .dock { display: none; }
    .hero { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 72px; align-items: center; margin-top: 40px; }
    h1 { font-size: 60px; margin-top: 0; }
    .lead { font-size: 19px; max-width: 34em; }
    .stage { margin: 0; }
    .iphone { width: 300px; padding: 11px; border-radius: 56px; }
    .iphone .screen { border-radius: 45px; }
    .iphone .island { top: 23px; width: 88px; height: 26px; border-radius: 14px; }
    .desk { display: block; margin-top: 32px; max-width: 460px; }
    .desk .cta { max-width: 360px; }
    .desk .note { text-align: left; }
    .try { display: flex; justify-content: center; gap: 6px; align-items: center; max-width: 360px; min-height: 48px; margin-top: 12px;
           border: 1px solid rgba(255,255,255,.3); color: inherit; text-decoration: none; font-size: 15px; }
    .try span { opacity: .7; }
    .try:hover { border-color: rgba(255,255,255,.6); }
    .steps { display: grid; grid-template-columns: repeat(3, 1fr); border-top: 0; gap: 16px; }
    .step { grid-template-columns: 1fr; border: 1px solid rgba(255,255,255,.14); padding: 18px; }
    .duo { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 40px; align-items: start; }
    .log { min-height: 320px; }
  }
</style>
</head>
<body>
<main${sms ? ' class="docked"' : ''}>
  <div class="bl" style="width:340px;height:340px;left:-140px;top:-60px;background:#1f8f6e"></div>
  <div class="bl" style="width:300px;height:300px;right:-150px;top:260px;background:#1d6f86"></div>
  <div class="bl" style="width:280px;height:280px;left:-120px;top:900px;background:#17604a"></div>
  <div class="bl" style="width:320px;height:320px;right:-160px;top:1500px;background:#1c5a6e"></div>

  <div class="top"><div class="brand">${icon('tag')} Hello Tag</div></div>

  <section class="hero">
  <div class="copy">
  <h1>A profile card for every event, by text.</h1>
  <p class="lead">Send an event link. Hello Tag makes a card that fits the event: your role, what you're working on, and the right links. Share it with one scan. No app, no login.</p>
  ${sms ? `<div class="desk">
    ${button}
    <a class="try tap" href="#try"><span>No iMessage?</span> <b>Try it in your browser →</b></a>
    ${number}
    ${consent}
  </div>` : ''}
  </div>

  <div class="stage" aria-hidden="true">
    <div class="iphone">
      <div class="btn" style="left:-3px;top:110px;height:30px"></div>
      <div class="btn" style="left:-3px;top:155px;height:48px"></div>
      <div class="btn" style="right:-3px;top:140px;height:70px"></div>
      <div class="screen"><img src="/assets/demo-screen.jpg" width="393" height="852" alt=""></div>
      <div class="island"></div>
    </div>
  </div>
  </section>

  ${sms ? '' : '<p class="note">The iMessage number is not set up yet. Try it on the web below.</p>'}

  <div class="feat">
    <div class="ft">${icon('wallet')}<b>Keep it in Wallet</b><span>Add your card to Apple Wallet and show the QR anytime.</span></div>
    <div class="ft">${icon('shield-check')}<b>Gone in 7 days</b><span>Cards delete themselves a week after you make them.</span></div>
  </div>

  <h2 class="sec">How it works</h2>
  <ol class="steps">
    <li class="step"><div class="num">${icon('link')}</div><div><b>Send the event link</b><span>Any event page. Hello Tag reads what kind of event it is.</span></div></li>
    <li class="step"><div class="num">${icon('forms')}</div><div><b>Answer in one message</b><span>Name, role, what you're working on, and the links that fit.</span></div></li>
    <li class="step"><div class="num">${icon('qrcode')}</div><div><b>Share your card</b><span>Show it to the people you meet. One scan and you're connected.</span></div></li>
  </ol>

  <div class="duo">
  <section id="try">
  <h2 class="sec">Web preview of the iMessage chat</h2>
  <p class="lede">No iMessage? This box runs the same bot, so you can see the flow here. The real thing happens in iMessage${sms ? ', from the button' : ''}.</p>
  <div class="chat" aria-label="Web preview of the iMessage chat">
    <div class="hd"><div class="av">${icon('tag')}</div><div>Hello Tag<small>Same bot as iMessage</small></div><span class="tagp">Preview</span></div>
    <div class="log" id="log" aria-live="polite"><div class="hint" id="hint">Type ${START_WORD} to begin</div></div>
    <p class="err" id="err"></p>
    <form id="f">
      <input id="t" name="t" autocomplete="off" placeholder="iMessage" aria-label="Message">
      <button class="send" type="submit" aria-label="Send">${icon('arrow-up')}</button>
    </form>
  </div>

  </section>
  <section>
  <h2 class="sec">Live conversations · last 5, redacted</h2>
  <div class="turns" id="turns"><p class="empty">No conversations yet.</p></div>
  </section>
  </div>

  <section class="wa" aria-label="Apple Wallet and 7-day cards">
    <div>
      <h2 class="big"><span class="w" style="--i:0">Keep</span> <span class="w" style="--i:1">it</span> <span class="w" style="--i:2">in</span> <span class="w" style="--i:3">Wallet.</span></h2>
      <p class="sub">Add your card to Apple Wallet and show the QR anytime, even offline. It's deleted after 7 days.</p>
    </div>
    <div class="slot" aria-hidden="true">
      <div class="pass"><div class="hd"><span>Hello Tag</span><span><small>EVENT</small>Web Summit</span></div><div class="lb">PRODUCT DESIGNER · NORTHPEAK</div><div class="nm">Lena Fischer</div><div class="qr"><i></i></div></div>
      <div class="pocket"><span>${icon('wallet')} Apple Wallet</span></div>
    </div>
  </section>

  <footer><span>Built for Merry Shipmas · <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a></span><span>Linq iMessage · Nebius gpt-oss-120b</span></footer>
</main>
${
  sms
    ? `<div class="dock" id="dock">
  ${button}
  ${number}
  ${consent}
</div>`
    : ''
}
<script>
  const id = localStorage.getItem('ht-id') || (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
  localStorage.setItem('ht-id', id);
  const log = document.getElementById('log');
  const t = document.getElementById('t');
  // "Try it in your browser": scroll down and put the cursor in the message box.
  document.querySelector('.try')?.addEventListener('click', () => setTimeout(() => t.focus({ preventScroll: true }), 400));
  const err = document.getElementById('err');

  // Desktop Wallet section: play once when it scrolls into view.
  const wa = document.querySelector('.wa');
  if (wa && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { wa.classList.add('in'); io.disconnect(); } }, { threshold: .35 });
    io.observe(wa);
  } else wa?.classList.add('in');

  // Soft glow from the point you touch, like the card page.
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.tap');
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--rx', (e.clientX - r.left) + 'px');
    el.style.setProperty('--ry', (e.clientY - r.top) + 'px');
    el.classList.remove('rip'); void el.offsetWidth; el.classList.add('rip');
  });
  document.addEventListener('animationend', (e) => e.target.classList?.remove('rip'));

  function bubble(box, cls, text) {
    const d = document.createElement('div');
    d.className = 'b ' + cls;
    if (/^https?:\\/\\/\\S+$/.test(text)) {
      const a = document.createElement('a');
      a.href = text; a.textContent = text; a.target = '_blank'; a.rel = 'noopener';
      d.appendChild(a);
    } else {
      d.textContent = text;
    }
    box.appendChild(d);
    return d;
  }
  function picture(box, src) {
    const d = document.createElement('div');
    d.className = 'b bot img';
    const i = document.createElement('img');
    i.src = src; i.alt = 'Your Hello Tag card';
    i.onload = () => { log.scrollTop = log.scrollHeight; };
    d.appendChild(i); box.appendChild(d);
  }

  t.addEventListener('input', () => { err.textContent = ''; });
  // Step aside while typing in the web tester, so the keyboard doesn't push the button over the box.
  const dock = document.getElementById('dock');
  t.addEventListener('focus', () => dock?.classList.add('away'));
  t.addEventListener('blur', () => dock?.classList.remove('away'));
  document.getElementById('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = t.value.trim();
    if (!text) { err.textContent = 'Type a message first, like ${START_WORD}.'; return; }
    document.getElementById('hint')?.remove();
    bubble(log, 'me', text);
    log.scrollTop = log.scrollHeight;
    t.value = '';
    try {
      const r = await fetch('/api/brain', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: id, text }) });
      const out = await r.json();
      const replies = out.replies || [];
      replies.forEach((line, i) => {
        // The card picture goes right after the first line, as in iMessage.
        bubble(log, 'bot', line);
        if (i === 0 && out.media && out.media[0]) picture(log, out.media[0]);
      });
      log.scrollTop = log.scrollHeight;
      loadTurns();
    } catch { err.textContent = 'Could not reach Hello Tag. Try again.'; }
  });

  async function loadTurns() {
    try {
      const { turns } = await (await fetch('/api/turns')).json();
      if (!turns.length) return;
      const box = document.getElementById('turns');
      box.textContent = '';
      for (const turn of turns) {
        const d = document.createElement('div'); d.className = 'turn';
        const m = document.createElement('div'); m.className = 'meta';
        m.textContent = (turn.channel === 'linq' ? 'imessage' : turn.channel) + ' · ' + turn.person + ' · ' + turn.latencyMs + ' ms · ' + new Date(turn.at).toLocaleTimeString();
        d.appendChild(m);
        if (turn.inbound) bubble(d, 'me', turn.inbound);
        for (const line of turn.replies) bubble(d, 'bot', line);
        box.appendChild(d);
      }
    } catch {}
  }
  loadTurns();
  setInterval(loadTurns, 5000);
</script>
${visitCounter}
</body>
</html>`;
}
