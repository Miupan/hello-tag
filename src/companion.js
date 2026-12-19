// Public companion page: one-tap iMessage button, web tester for judges
// without an iPhone, and a live redacted mirror of the last 5 turns.

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

export function renderCompanion({ phone }) {
  const e164 = /^\+[1-9]\d{6,14}$/.test(phone ?? '') ? phone : null;
  const sms = e164 ? `sms:${e164}?&body=START` : null;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#000000">
<title>Hello Tag: your event name tag, by text</title>
<meta property="og:title" content="Hello Tag">
<meta property="og:description" content="Text an event link. Get a name tag with a QR code, right in iMessage.">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #000; color: #f5f5f7; line-height: 1.5;
         font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; }
  main { max-width: 560px; margin: 0 auto; padding: max(28px, env(safe-area-inset-top)) 20px 48px; }
  h1 { font-size: 40px; line-height: 1.05; margin: 8px 0 12px; letter-spacing: -.02em; }
  .kick { font-size: 13px; letter-spacing: .08em; opacity: .6; }
  .lead { font-size: 18px; opacity: .85; margin: 0 0 24px; }
  .cta { display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 56px;
         background: #fff; color: #000; font-size: 17px; font-weight: 600; text-decoration: none; }
  .note { font-size: 13px; opacity: .6; margin: 10px 0 0; }
  ol { padding-left: 20px; margin: 28px 0; } li { margin: 6px 0; }
  h2 { font-size: 13px; letter-spacing: .08em; opacity: .6; font-weight: 500; margin: 40px 0 12px; }
  .box { border: .5px solid rgba(255,255,255,.2); padding: 14px; }
  .log { min-height: 120px; max-height: 340px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
  .b { max-width: 85%; padding: 8px 12px; border-radius: 18px; font-size: 15px; white-space: pre-wrap; overflow-wrap: anywhere; }
  .me { align-self: flex-end; background: #0a84ff; }
  .bot { align-self: flex-start; background: #262628; }
  .bot a { color: #64d2ff; }
  .bot img { display: block; width: 160px; margin-top: 8px; background: #fff; }
  form { display: flex; gap: 8px; margin-top: 12px; }
  input { flex: 1; min-height: 44px; background: #1c1c1e; color: #fff; border: .5px solid rgba(255,255,255,.2);
          padding: 0 12px; font-size: 16px; }
  button { min-height: 44px; padding: 0 16px; background: #fff; color: #000; border: 0; font-weight: 600; font-size: 15px; }
  .err { color: #ff6961; font-size: 13px; margin: 6px 0 0; min-height: 1em; }
  .turn { border-bottom: .5px solid rgba(255,255,255,.15); padding: 10px 0; font-size: 14px; }
  .turn .meta { font: 11px ui-monospace, SFMono-Regular, monospace; opacity: .55; }
</style>
</head>
<body>
<main>
  <div class="kick">HELLO TAG</div>
  <h1>Your event name tag, by text.</h1>
  <p class="lead">Text an event link. Hello Tag reads the event, asks what fits it, and sends back a name tag with a QR code. No app, no login.</p>
  ${
    sms
      ? `<a class="cta" href="${esc(sms)}">Text START on iMessage</a>
  <p class="note">Opens Messages with START ready to send to ${esc(e164)}.</p>`
      : '<p class="note">The iMessage number is not set up yet. Try the web tester below.</p>'
  }
  <ol>
    <li>Send the link to the event you're going to.</li>
    <li>Answer one question: your name, what you're working on, and the links that fit this event.</li>
    <li>Get your tag and QR. Show it at the door, people scan, you're connected.</li>
  </ol>

  <h2>TRY IT ON THE WEB</h2>
  <div class="box">
    <div class="log" id="log" aria-live="polite"></div>
    <form id="f">
      <input id="t" name="t" autocomplete="off" placeholder="START" aria-label="Message">
      <button type="submit">Send</button>
    </form>
    <p class="err" id="err"></p>
  </div>

  <h2>LIVE CONVERSATIONS (LAST 5, REDACTED)</h2>
  <div id="turns"><p class="note">No conversations yet.</p></div>
</main>
<script>
  const id = localStorage.getItem('ht-id') || (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
  localStorage.setItem('ht-id', id);
  const log = document.getElementById('log');
  const t = document.getElementById('t');
  const err = document.getElementById('err');

  function bubble(cls, text, img) {
    const d = document.createElement('div');
    d.className = 'b ' + cls;
    if (/^https?:\\/\\/\\S+$/.test(text)) {
      const a = document.createElement('a');
      a.href = text; a.textContent = text; a.target = '_blank'; a.rel = 'noopener';
      d.appendChild(a);
    } else {
      d.textContent = text;
    }
    if (img) { const i = document.createElement('img'); i.src = img; i.alt = 'QR code'; d.appendChild(i); }
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
  }

  t.addEventListener('input', () => { err.textContent = ''; });
  document.getElementById('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = t.value.trim();
    if (!text) { err.textContent = 'Type a message first, like START.'; return; }
    bubble('me', text);
    t.value = '';
    try {
      const r = await fetch('/api/brain', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: id, text }) });
      const out = await r.json();
      (out.replies || []).forEach((line, i, all) => bubble('bot', line, i === all.length - 1 && out.media ? out.media[0] : null));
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
        m.textContent = turn.channel + ' · ' + turn.person + ' · ' + turn.latencyMs + ' ms · ' + new Date(turn.at).toLocaleTimeString();
        const a = document.createElement('div'); a.textContent = '> ' + turn.inbound;
        const b = document.createElement('div'); b.style.opacity = '.75'; b.textContent = turn.replies.join(' / ');
        d.append(m, a, b); box.appendChild(d);
      }
    } catch {}
  }
  loadTurns();
  setInterval(loadTurns, 5000);
</script>
</body>
</html>`;
}
