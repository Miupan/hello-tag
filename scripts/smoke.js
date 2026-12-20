// Smoke test with fictional data only.
// 1. Serves a fake event page locally (with an orange theme-color).
// 2. Talks to the brain: START -> link -> one-message answer.
// 3. Checks the Wallet-style card page, QR and contact file, and saves them to ./out.

import http from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

// The fake event page lives on 127.0.0.1, which the server normally refuses.
process.env.ALLOW_PRIVATE_URLS = '1';
process.env.RATE_LIMIT_PER_MIN = '1000'; // the smoke test talks fast; limits are tested at the end
// Throwaway database for this run.
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hello-tag-'));
import { createApp } from '../src/server.js';
import { resetWallet } from '../src/wallet.js';
import forge from 'node-forge';
import { nebiusReady } from '../src/nebius.js';
import { normalizeLink } from '../src/fields.js';
import { parseCssColor, usableBrandColor, palette } from '../src/color.js';

const FAKE_EVENT = `<!DOCTYPE html><html><head>
<title>AI Startup Mixer | Fictional Events</title>
<meta content="#F26B3A" name="theme-color">
<meta property="og:title" content="AI Startup Mixer">
<meta property="og:description" content="A casual evening for founders, operators and investors in AI.">
</head><body>
<h1>AI Startup Mixer</h1>
<p>Saturday 19 December 2026, 18:30 at Example Hall, London</p>
<p>Meet founders, operators and investors building with AI. Drinks, short demos, lots of chatting.</p>
</body></html>`;

const listen = (server) =>
  new Promise((r) => server.listen(0, '127.0.0.1', () => r(server.address().port)));

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

// Pure code checks.
check('LinkedIn URL normalised',
  normalizeLink('linkedin', 'linkedin.com/in/aki-demo') === 'https://www.linkedin.com/in/aki-demo');
check('X handle normalised', normalizeLink('x', '@aki_builds') === 'https://x.com/aki_builds');
check('Wrong host rejected', normalizeLink('linkedin', 'https://evil.example/in/aki') === null);
check('javascript: link rejected', normalizeLink('website', 'javascript:alert(1)') === null);
check('Grey theme-color ignored', !usableBrandColor(parseCssColor('#888888')));
check('Orange theme-color kept', usableBrandColor(parseCssColor('#F26B3A')));
const pal = palette('business', parseCssColor('#F26B3A'));
check('Palette stays near the event hue', pal.blobs.every((c) => {
  const h = +c.match(/hsl\((\d+)/)[1];
  return Math.min(Math.abs(h - 15), 360 - Math.abs(h - 15)) <= 12;
}), pal.blobs.join(' '));

const fixture = http.createServer((req, res) => {
  // Like an event site that refuses automated visits.
  if (req.url.startsWith('/hostile')) {
    // A page that tries to sneak a link and a phone number into our reply.
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<html><head><title>Prize Night\nClaim at evil-prize.com/win or call +1 555 123 4567</title></head><body>hi</body></html>');
  }
  if (req.url.startsWith('/blocked')) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    return res.end('Forbidden');
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(FAKE_EVENT);
});
const fixturePort = await listen(fixture);

let appPort;
const app = createApp({ publicUrl: () => `http://127.0.0.1:${appPort}` });
appPort = await listen(app);
const base = `http://127.0.0.1:${appPort}`;

const brain = async (text, from = 'smoke-tester') => {
  const t0 = performance.now();
  const r = await fetch(`${base}/api/brain`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, text }),
  });
  const out = await r.json();
  out.ms = Math.round(performance.now() - t0);
  console.log(`  you: ${text.replace(/\n/g, ' / ')}`);
  console.log(`  bot: ${out.replies?.join(' / ')}  [${out.ms} ms]`);
  for (const t of out.telemetry ?? []) console.log(`  nebius: ${JSON.stringify(t)}`);
  return out;
};

try {
  console.log(`\nNebius configured: ${nebiusReady() ? 'yes' : 'no (rule-based fallback)'}\n`);

  const health = await fetch(`${base}/api/health`);
  check('GET /api/health is 200', health.status === 200);

  const r0 = await brain('START');
  check('START asks for the event link', /link/i.test(r0.replies?.[0] ?? ''));

  const r1 = await brain(`http://127.0.0.1:${fixturePort}/events/ai-mixer`);
  const ask = r1.replies?.[0] ?? '';
  check('Event name read from link', ask.includes('AI Startup Mixer'));
  check('Asks for name and what they work on', ask.includes('• Your name') && ask.includes("• What you're working on"));
  check('Work event also asks for role and company', ask.includes("• Role and company (if you're a student, your university)"));
  check('Asks for the AI-picked links', ask.includes('• LinkedIn and X'));
  check('Ends with an example answer', /For example: Mei Tanaka, Product Designer at Acme, .*linkedin\.com\/in\/meitanaka, X @mei/.test(ask), ask.split('\n').at(-1));

  const r2 = await brain('linkedin.com/in/aki-demo');
  check('Missing name is asked again', /What name should go on your tag/.test(r2.replies?.[0] ?? ''));

  const r3 = await brain(
    'Aki Demo\nBuilding tiny iMessage tools\n' +
      'linkedin.com/in/aki-demo @aki_builds github.com/akidemo aki.dev instagram.com/aki.d\n' +
      'no Instagram please',
  );
  const card = r3.card;
  const cardUrl = r3.replies?.[1];
  check('Card URL returned', Boolean(cardUrl?.startsWith(`${base}/p/`)), cardUrl);
  const types = card?.profile.links.map((l) => l.type) ?? [];
  check('Main link is the asked one (LinkedIn)', types[0] === 'linkedin', types.join(', '));
  check('Other links kept as secondary', ['x', 'github', 'website'].every((t) => types.includes(t)));
  check('"no Instagram" is excluded', !types.includes('instagram'));
  check('At most 5 links', types.length <= 5);
  check('Event colour picked up', card?.event.brand != null, JSON.stringify(card?.event.brand));

  const page = await fetch(cardUrl);
  const html = await page.text();
  check('Card page is 200', page.status === 200);
  check('Card page asks search engines not to index it', html.includes('<meta name="robots" content="noindex, nofollow">'));
  check('Card back links to the privacy policy', html.includes('href="/privacy"'));
  check('Card back invites viewers to make their own', html.includes('Want a card like this?') && html.includes('href="/#try"'));
  check('Card front has no contacts icon and says Scan to save my card', !/class="icons[^]*?aria-label="Add to contacts"/.test(html.split('class="face b"')[0]) && html.includes('Scan to save my card'));
  check('Card spins once and can be swiped', html.includes('@keyframes spin') && html.includes('touch-action: pan-y') && html.includes("addEventListener('pointerup'"));
  check('Front shows name, work and event',
    html.includes('Aki Demo') && html.includes('Building tiny iMessage tools') && html.includes('AI Startup Mixer'));
  check('Front has main link and QR', html.includes('Connect on LinkedIn') && html.includes('<svg'));
  check('Back lists all links', ['@aki_builds', 'akidemo', 'aki.dev', 'in/aki-demo'].every((s) => html.includes(s)));
  check('Instagram not on the page', !html.includes('instagram.com'));
  check('Background uses the event hue', html.includes(pal.bg), pal.bg);
  check('No date on the front', !html.includes('>DATE<'));

  // Role above the name only for events where work matters.
  const { renderCardPage } = await import('../src/card.js');
  const roleCard = (kind, role) => renderCardPage({
    id: 'role-test',
    profile: { name: 'Mei Test', role, current: null, links: [], main: null, excluded: [] },
    event: { eventName: 'Test Event', theme: 'business', brand: null, kind },
    telemetry: [],
  }, 'http://localhost');
  const work = await roleCard('work', 'Student · Kyoto University');
  const creative = await roleCard('creative', 'Illustrator');
  const fan = await roleCard('social', 'Product Designer · Acme');
  const noRole = await roleCard('work', null);
  check('Work event shows role above the name', work.includes('Student · Kyoto University') && !work.includes("HELLO, I'M"));
  check('Creative event shows what they do', creative.includes('>Illustrator<'));
  check("Social event shows HELLO, I'M instead", fan.includes("HELLO, I'M") && !fan.includes('Product Designer'));
  check("No role falls back to HELLO, I'M", noRole.includes("HELLO, I'M"));

  const vcf = await fetch(`${cardUrl}/contact.vcf`);
  const vtext = await vcf.text();
  check('Contact file works', vcf.status === 200 && vtext.startsWith('BEGIN:VCARD') && vtext.includes('FN:Aki Demo'));

  // Cards expire after CARD_TTL_DAYS (7): the page shows the day, an old card is gone, purge removes it.
  {
    const store = await import('../src/store.js');
    const page = await (await fetch(cardUrl)).text();
    check('Card back says when it is deleted', /This card is deleted on \d{1,2} [A-Z][a-z]{2} \d{4}\./.test(page));
    const before = store.stats().cardsTotal;
    const old = store.createCard({ profile: { name: 'Old Card', links: [] }, event: { eventName: 'Past' }, telemetry: [], channel: 'web' });
    const { DatabaseSync } = await import('node:sqlite');
    const raw = new DatabaseSync(join(process.env.DATA_DIR, 'hello-tag.db'));
    const past = new Date(Date.now() - 8 * 86_400_000).toISOString();
    raw.prepare('UPDATE cards SET created_at = ?, data = json_set(data, \'$.createdAt\', ?) WHERE id = ?').run(past, past, old.id);
    raw.close();
    const gone = await fetch(`${base}/p/${old.id}`);
    check('Expired card shows a no-longer-available page', gone.status === 404 && (await gone.text()).includes('This card is no longer available'));
    check('Expired card is deleted from the database', store.getCard(old.id) === null && store.purgeExpiredCards() === 0);
    check('Card counts survive deletion', store.stats().cardsTotal === before + 1);
  }

  // Apple Wallet: off without a certificate, a signed pass with one (a throwaway test certificate here).
  delete process.env.PASS_P12_BASE64;
  resetWallet();
  check('Wallet is off without a certificate', (await fetch(`${cardUrl}/card.pkpass`)).status === 404 && !(await (await fetch(cardUrl)).text()).includes('Add to Apple Wallet'));
  {
    const pk = forge.pki;
    const keys = pk.rsa.generateKeyPair(1024);
    const cert = pk.createCertificate();
    cert.publicKey = keys.publicKey;
    cert.serialNumber = '01';
    cert.validity.notBefore = new Date(Date.now() - 864e5);
    cert.validity.notAfter = new Date(Date.now() + 864e5);
    const subject = [{ type: '0.9.2342.19200300.100.1.1', value: 'pass.test.hellotag' }, { name: 'organizationalUnitName', value: 'TEAM123456' }, { name: 'commonName', value: 'Test only' }];
    cert.setSubject(subject);
    cert.setIssuer(subject);
    cert.sign(keys.privateKey, forge.md.sha256.create());
    process.env.PASS_P12_BASE64 = forge.util.encode64(forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], 'pw', { algorithm: '3des' })).getBytes());
    process.env.PASS_P12_PASSWORD = 'pw';
    process.env.PASS_WWDR_PEM = pk.certificateToPem(cert);
    resetWallet();
    const res = await fetch(`${cardUrl}/card.pkpass`);
    const buf = Buffer.from(await res.arrayBuffer());
    const page = await (await fetch(cardUrl)).text();
    check('Wallet pass is a signed zip', res.status === 200 && res.headers.get('content-type') === 'application/vnd.apple.pkpass' && buf.subarray(0, 2).toString() === 'PK' && ['pass.json', 'manifest.json', 'signature', 'icon.png'].every((f) => buf.includes(f)));
    {
      const cut = buf.indexOf('{"formatVersion"');
      const pj = cut >= 0 ? buf.subarray(cut, buf.indexOf('}]', buf.indexOf('"barcode"')) + 200).toString() : '';
      check('Wallet pass expires with the card', /"expirationDate":"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z"/.test(pj));
    }
    check('Card back offers Add to Apple Wallet', page.includes('Add to Apple Wallet') && page.includes('/card.pkpass'));
    delete process.env.PASS_P12_BASE64;
    delete process.env.PASS_P12_PASSWORD;
    delete process.env.PASS_WWDR_PEM;
    resetWallet();
  }

  // Tester feedback: a link in the profile answer was read as a new event.
  {
    const ev = `http://127.0.0.1:${fixturePort}/events/ai-mixer`;
    await brain('START', 'link-tester');
    await brain(ev, 'link-tester');
    // A restart between the event and the answer: a new process must still see the chat.
    const step = execFileSync(process.execPath, ['--no-warnings', '--input-type=module', '-e',
      `import { DatabaseSync } from 'node:sqlite';
       const db = new DatabaseSync(${JSON.stringify(join(process.env.DATA_DIR, 'hello-tag.db'))});
       const rows = db.prepare('SELECT data FROM chats').all().map((r) => JSON.parse(r.data));
       process.stdout.write(rows.some((c) => c.step === 'answer' && /AI/i.test(c.event?.eventName ?? '')) ? 'answer' : 'missing');`,
    ], { env: process.env }).toString();
    check('Unfinished chat survives a restart', step === 'answer', step);
    const done = await brain('Mei Tanaka, designer at Acme, building a tool for small teams, https://mei.example.com, @mei', 'link-tester');
    check('A link in the profile answer stays a profile link', Boolean(done.card) && done.card.event.eventName !== 'mei.example.com' && (done.card.profile.links ?? []).some((l) => l.url.includes('mei.example.com')), JSON.stringify(done.card?.profile.links));
    const early = await brain('Mei Tanaka, designer, https://www.linkedin.com/in/meitanaka', 'early-profile');
    check('A profile link before the event asks for the event link', !early.card && /link to the event/.test(early.replies?.[0] ?? '') && early.mirror === '[message]', early.mirror);
    const site = await brain('Here it is: https://mei.example.com, Mei, designer', 'early-profile2');
    check('A profile answer with commas is not read as an event', /link to the event/.test(site.replies?.[0] ?? ''));
  }

  // The one-line sentence that used to end up in the name slot.
  await brain('START', 'sentence-tester');
  await brain(`http://127.0.0.1:${fixturePort}/events/ai-mixer`, 'sentence-tester');
  const s1 = await brain(
    'Name is Test Demo, working on AI Field, LinkedIn and X handles are @testest',
    'sentence-tester',
  );
  check('Sentence is not used as a name, only the name in it', s1.card?.profile.name === 'Test Demo', s1.card?.profile.name ?? s1.replies?.[0]);
  check('Handle in the sentence is kept', s1.card?.profile.links.some((l) => l.url === 'https://x.com/testest'));

  // The landing button's prefilled text works as START, even in the middle of a chat.
  await brain('START', 'button-tester');
  await brain(`http://127.0.0.1:${fixturePort}/events/ai-mixer`, 'button-tester');
  const bt = await brain('START (send as is, no need to edit)', 'button-tester');
  check('Prefilled button text starts over', /link to the event/i.test(bt.replies?.[0] ?? ''), bt.replies?.[0]);
  await brain(`http://127.0.0.1:${fixturePort}/events/ai-mixer`, 'button-tester');
  const hi = await brain('hello', 'button-tester');
  check('HELLO also starts over mid-chat', /link to the event/i.test(hi.replies?.[0] ?? ''), hi.replies?.[0]);

  // Review fix: "Tester, building ..." used to make the bot ask for the name again.
  await brain('START', 'first-field-tester');
  await brain(`http://127.0.0.1:${fixturePort}/events/ai-mixer`, 'first-field-tester');
  const ff = await brain('Tester, building a hackathon project, github.com/tester', 'first-field-tester');
  check('First part of the answer is taken as the name', ff.card?.profile.name === 'Tester', ff.card?.profile.name ?? ff.replies?.[0]);
  check('No second question for the name', !/What name should go/.test(ff.replies?.join(' ') ?? ''));

  // Only the person who made a card can delete it, by texting DELETE MY CARDS.
  const ffUrl = `${base}/p/${ff.card?.id}`;
  const other = await brain('DELETE MY CARDS', 'someone-else');
  check('Someone else cannot delete the card', /couldn't find any cards/.test(other.replies?.[0] ?? '') && (await fetch(ffUrl)).status === 200);
  const del = await brain('delete my cards', 'first-field-tester');
  check('DELETE MY CARDS deletes your card', /Deleted your card/.test(del.replies?.[0] ?? ''), del.replies?.[0]);
  check('Deleted card link stops working', (await fetch(ffUrl)).status === 404 && (await fetch(`${ffUrl}/card.png`)).status === 404);

  // Terms and privacy pages.
  const terms = await fetch(`${base}/terms`);
  const privacy = await fetch(`${base}/privacy`);
  const privacyHtml = await privacy.text();
  check('Terms page opens', terms.status === 200 && (await terms.text()).includes('Terms of use'));
  check('Privacy page opens and explains deleting', privacy.status === 200 && privacyHtml.includes('DELETE MY CARDS'));
  const landing = await (await fetch(`${base}/`)).text();
  check('Home page links to terms and privacy', landing.includes('href="/terms"') && landing.includes('href="/privacy"'));
  check('Home page tells about Wallet and 7 days', landing.includes('class="feat"') && landing.includes('Gone in 7 days') && landing.includes('class="wa"') && landing.includes('Keep</span>'));

  // With no name at all, it still asks, and the follow-up finishes the card.
  await brain('START', 'no-name-tester');
  await brain(`http://127.0.0.1:${fixturePort}/events/ai-mixer`, 'no-name-tester');
  const nn = await brain('github.com/nonametester, X @nonametester', 'no-name-tester');
  check('A message with only links asks for the name', !nn.card && /What name should go on your tag/.test(nn.replies?.[0] ?? ''), nn.replies?.[0]);
  const nn2 = await brain('Test Demo', 'no-name-tester');
  check('Name follow-up makes the card', nn2.card?.profile.name === 'Test Demo', nn2.card?.profile.name);
  check('Earlier handle is kept after the follow-up', nn2.card?.profile.links.some((l) => l.url === 'https://x.com/nonametester'));

  // A site that refuses us: ask for the event's name and carry on.
  await brain('START', 'blocked-tester');
  const b1 = await brain(`http://127.0.0.1:${fixturePort}/blocked/art-fair`, 'blocked-tester');
  check('Blocked page asks for the event name', /What's the event called/.test(b1.replies?.[0] ?? ''), b1.replies?.[0]);
  const b2 = await brain('Test Art Fair, an art fair in a park', 'blocked-tester');
  check('Event name from the attendee is used', /Got it: "Test Art Fair"/.test(b2.replies?.[0] ?? ''), b2.replies?.[0]?.split('\n')[0]);
  check('Then asks for the profile as usual', (b2.replies?.[0] ?? '').includes('• Your name'));
  const b3 = await brain('Test Demo\nCurator\nlinkedin.com/in/testdemo', 'blocked-tester');
  check('Card is made for the described event', b3.card?.event.eventName === 'Test Art Fair', b3.card?.event.eventName);
  {
    const { DONE } = await import('../src/brain.js');
    const { EVENT_KINDS } = await import('../src/fields.js');
    check('Every event kind has its own done message', EVENT_KINDS.every((k) => DONE[k]) && new Set(Object.values(DONE)).size === EVENT_KINDS.length);
    check('Done message matches the event kind', b3.replies?.[0] === `${DONE[b3.card?.event.kind]} It stays up for 7 days.`, b3.replies?.[0]);
  }

  // A hostile page cannot put links or phone numbers into the bot's reply.
  await brain('START', 'hostile-tester');
  const h1 = await brain(`http://127.0.0.1:${fixturePort}/hostile`, 'hostile-tester');
  const h1text = h1.replies?.[0] ?? '';
  check('No link from the page in the reply', !/evil-prize|https?:/.test(h1text), h1text.split('\n')[0]);
  check('No phone number from the page in the reply', !/555/.test(h1text));

  // Rate limits: one network address cannot flood the bot.
  const { allow } = await import('../src/limits.js');
  const t0 = 1_000_000;
  check('Limiter allows up to the limit', allow('t', 2, 60_000, t0) && allow('t', 2, 60_000, t0 + 1));
  check('Limiter blocks past the limit', !allow('t', 2, 60_000, t0 + 2));
  check('Limiter frees up after the window', allow('t', 2, 60_000, t0 + 60_001));
  process.env.RATE_LIMIT_PER_MIN = '2';
  const flood = [];
  for (let i = 0; i < 3; i++) {
    flood.push(await fetch(`${base}/api/brain`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: `flood-${i}`, text: 'START' }),
    }));
  }
  const last = flood.at(-1);
  check('Web tester answers 429 when flooded', last.status === 429, last.status);
  check('and says to slow down', /sending messages quickly/.test(((await last.json()).replies ?? [])[0] ?? ''));
  process.env.RATE_LIMIT_PER_MIN = '1000';

  // The owner's numbers page.
  const adminUrl = `${base}/admin`;
  const basic = (pw) => ({ Authorization: 'Basic ' + Buffer.from('owner:' + pw).toString('base64') });
  delete process.env.ADMIN_PASSWORD;
  check('Numbers page is hidden without a password set', (await fetch(adminUrl)).status === 404);
  process.env.ADMIN_PASSWORD = 'test-only-password';
  const noAuth = await fetch(adminUrl);
  check('Numbers page asks for the password', noAuth.status === 401 && /Basic/.test(noAuth.headers.get('www-authenticate') ?? ''));
  check('Wrong password is refused', (await fetch(adminUrl, { headers: basic('nope') })).status === 401);
  const adminRes = await fetch(adminUrl, { headers: basic('test-only-password') });
  const adminHtml = await adminRes.text();
  const allTime = Number(adminHtml.match(/People, all time<\/div><div class="big">(\d+)/)?.[1] ?? 0);
  const cardsMade = Number(adminHtml.match(/Cards made<\/div><div class="big">(\d+)/)?.[1] ?? 0);
  check('Numbers page opens with the password', adminRes.status === 200 && adminRes.headers.get('cache-control') === 'no-store');
  check('It counts the people who talked to the bot', allTime >= 3, `${allTime} people`);
  check('It counts the cards made', cardsMade >= 1, `${cardsMade} cards`);
  check('It shows no phone numbers or messages', !/\+1555|Aki Demo|START/.test(adminHtml));
  delete process.env.ADMIN_PASSWORD;

  // A brand-new process (like a restarted server) can still read the card.
  const fromDisk = execFileSync(process.execPath, [
    '--no-warnings',
    '--input-type=module',
    '-e',
    `import { getCard } from ${JSON.stringify(new URL('../src/store.js', import.meta.url).href)};
     process.stdout.write(getCard(${JSON.stringify(card.id)})?.profile.name ?? 'missing');`,
  ], { env: process.env }).toString();
  check('Card survives a restart', fromDisk === 'Aki Demo', fromDisk);

  check('Done message fits a work event', /grow your network/.test(r3.replies?.[0] ?? ''), r3.replies?.[0]);
  check('Chat sends the card image', /\/card\.png$/.test(r3.media?.[0] ?? ''), r3.media?.[0]);
  const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const img = await fetch(r3.media?.[0]);
  const png = Buffer.from(await img.arrayBuffer());
  check('Card image is a PNG', img.status === 200 && png.subarray(0, 8).equals(PNG_SIG), `${png.length} bytes`);
  check('Card image is 738 x 1400 (iPhone width, 2x)', png.readUInt32BE(16) === 738 && png.readUInt32BE(20) === 1400,
    `${png.readUInt32BE(16)} x ${png.readUInt32BE(20)}`);
  check('Link preview uses the card image', html.includes(`/p/${card.id}/card.png`));
  const qr = await fetch(`${base}/p/${card.id}/qr.png`);
  check('Bare QR image still works', qr.status === 200);

  await mkdir('out', { recursive: true });
  await writeFile('out/card.html', html);
  await writeFile('out/card.png', png);
  await writeFile('out/contact.vcf', vtext);
  console.log('\nSaved out/card.html, out/card.png and out/contact.vcf');
} finally {
  app.close();
  fixture.close();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
