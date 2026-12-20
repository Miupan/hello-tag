// Apple Wallet pass for a card (.pkpass): pass.json + images + manifest, signed with the
// owner's Pass Type ID certificate. Off unless the certificate is set, so the button only
// shows when a pass can really be made.
//
// Env:
//   PASS_P12_BASE64   the Pass Type ID certificate and key, exported from Keychain as .p12, base64
//   PASS_P12_PASSWORD the password chosen when exporting it
//   PASS_WWDR_PEM     optional: Apple's WWDR intermediate (PEM). Default: assets/pass/AppleWWDRCAG4.cer

import { createHash } from 'node:crypto';
import { crc32 } from 'node:zlib';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import forge from 'node-forge';
import { palette } from './color.js';
import { displayHandle } from './card.js';
import { expiresAt } from './store.js';

const ASSETS = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'pass');
const IMAGES = ['icon.png', 'icon@2x.png', 'icon@3x.png', 'logo.png', 'logo@2x.png', 'logo@3x.png'];

const LABEL = { linkedin: 'LinkedIn', x: 'X', instagram: 'Instagram', github: 'GitHub', website: 'Website' };

let identity; // undefined = not loaded yet, null = not set up or broken

function loadWwdr() {
  if (process.env.PASS_WWDR_PEM) return forge.pki.certificateFromPem(process.env.PASS_WWDR_PEM.replace(/\\n/g, '\n'));
  const file = join(ASSETS, 'AppleWWDRCAG4.cer');
  if (!existsSync(file)) throw new Error('Apple WWDR certificate missing');
  const raw = readFileSync(file);
  if (raw.toString('latin1').startsWith('-----BEGIN')) return forge.pki.certificateFromPem(raw.toString('utf8'));
  return forge.pki.certificateFromAsn1(forge.asn1.fromDer(raw.toString('binary')));
}

function loadIdentity() {
  if (identity !== undefined) return identity;
  identity = null;
  const b64 = process.env.PASS_P12_BASE64?.replace(/\s+/g, '');
  if (!b64) return identity;
  try {
    const p12 = forge.pkcs12.pkcs12FromAsn1(
      forge.asn1.fromDer(forge.util.decode64(b64)),
      process.env.PASS_P12_PASSWORD ?? '',
    );
    const cert = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag]?.[0]?.cert;
    const keyBag =
      p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag]?.[0] ??
      p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag]?.[0];
    if (!cert || !keyBag?.key) throw new Error('the .p12 has no certificate or key');
    // A Pass Type ID certificate names the pass type (UID) and the team (OU).
    const field = (name) => cert.subject.attributes.find((a) => a.name === name || a.shortName === name || a.type === name)?.value;
    const passTypeIdentifier = field('0.9.2342.19200300.100.1.1') ?? field('UID');
    const teamIdentifier = field('OU') ?? field('organizationalUnitName');
    if (!passTypeIdentifier?.startsWith('pass.') || !teamIdentifier) throw new Error('not a Pass Type ID certificate');
    identity = { cert, key: keyBag.key, wwdr: loadWwdr(), passTypeIdentifier, teamIdentifier };
    console.log(`[wallet] ready for ${passTypeIdentifier}`);
  } catch (err) {
    console.error('[wallet] off:', err.message);
  }
  return identity;
}

export const walletReady = () => Boolean(loadIdentity());

// "hsl(165 56% 28%)" -> "rgb(31, 112, 93)"
function hslToRgb(value) {
  const m = /hsl\((\d+)\s+(\d+)%\s+(\d+)%\)/.exec(value);
  if (!m) return 'rgb(22, 25, 29)';
  const [h, s, l] = [+m[1], +m[2] / 100, +m[3] / 100];
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return `rgb(${f(0)}, ${f(8)}, ${f(4)})`;
}

export function passJson(card, publicUrl, id = loadIdentity()) {
  const p = card.profile;
  const ev = card.event ?? {};
  const cardUrl = `${publicUrl}/p/${card.id}`;
  // A deeper shade of the card's own colour, so white text stays readable.
  const shade = palette(ev.theme, ev.brand).blobs[1].replace(/(\d+)%\)$/, (_, l) => `${Math.min(+l, 30)}%)`);
  const links = (p.links ?? []).filter((l) => !(p.excluded ?? []).includes(l.type));
  return {
    formatVersion: 1,
    passTypeIdentifier: id?.passTypeIdentifier ?? 'pass.example.hellotag',
    teamIdentifier: id?.teamIdentifier ?? 'TEAMID0000',
    serialNumber: card.id,
    // Wallet greys the pass out when its card is deleted.
    ...(Number.isNaN(expiresAt(card).getTime()) ? {} : { expirationDate: expiresAt(card).toISOString().replace(/\.\d{3}Z$/, 'Z') }),
    organizationName: 'Hello Tag',
    description: `${p.name}'s Hello Tag card`,
    logoText: 'Hello Tag',
    backgroundColor: hslToRgb(shade),
    foregroundColor: 'rgb(255, 255, 255)',
    labelColor: 'rgb(210, 225, 222)',
    generic: {
      headerFields: ev.eventName ? [{ key: 'event', label: 'EVENT', value: ev.eventName }] : [],
      primaryFields: [
        {
          key: 'name',
          label: ev.kind && ev.kind !== 'social' && p.role ? p.role : "HELLO, I'M",
          value: p.name,
        },
      ],
      secondaryFields: p.current ? [{ key: 'current', label: 'WORKING ON', value: p.current }] : [],
      backFields: [
        ...links.map((l, i) => ({
          key: `link${i}`,
          label: LABEL[l.type] ?? 'Link',
          value: l.url,
          attributedValue: `<a href="${l.url.replace(/"/g, '%22')}">${displayHandle(l.type, l.url)}</a>`,
        })),
        { key: 'card', label: 'Card', value: cardUrl, attributedValue: `<a href="${cardUrl}">Open card</a>` },
        { key: 'made', label: 'Made with', value: `Hello Tag · ${publicUrl}` },
      ],
    },
    barcodes: [{ format: 'PKBarcodeFormatQR', message: cardUrl, messageEncoding: 'iso-8859-1', altText: 'Scan to save my card' }],
    barcode: { format: 'PKBarcodeFormatQR', message: cardUrl, messageEncoding: 'iso-8859-1', altText: 'Scan to save my card' },
  };
}

// PKCS#7 detached signature of manifest.json, as Wallet expects.
function sign(manifest, id) {
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(manifest.toString('binary'));
  p7.addCertificate(id.cert);
  p7.addCertificate(id.wwdr);
  p7.addSigner({
    key: id.key,
    certificate: id.cert,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date() },
    ],
  });
  p7.sign({ detached: true });
  return Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), 'binary');
}

// Plain zip, stored (no compression): small files, and Wallet reads it fine.
function zip(files) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name);
    const crc = crc32(data) >>> 0;
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x0800, 6); // UTF-8 names
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt32LE(data.length, 22);
    head.writeUInt16LE(n.length, 26);
    local.push(head, n, data);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(20, 4);
    dir.writeUInt16LE(20, 6);
    dir.writeUInt16LE(0x0800, 8);
    dir.writeUInt32LE(crc, 16);
    dir.writeUInt32LE(data.length, 20);
    dir.writeUInt32LE(data.length, 24);
    dir.writeUInt16LE(n.length, 28);
    dir.writeUInt32LE(offset, 42);
    central.push(dir, n);
    offset += 30 + n.length + data.length;
  }
  const size = central.reduce((s, b) => s + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, ...central, end]);
}

export function walletPass(card, publicUrl) {
  const id = loadIdentity();
  if (!id) throw new Error('Wallet passes are not set up');
  const files = [['pass.json', Buffer.from(JSON.stringify(passJson(card, publicUrl, id)))]];
  for (const name of IMAGES) files.push([name, readFileSync(join(ASSETS, name))]);
  const manifest = Buffer.from(
    JSON.stringify(Object.fromEntries(files.map(([n, d]) => [n, createHash('sha1').update(d).digest('hex')]))),
  );
  files.push(['manifest.json', manifest], ['signature', sign(manifest, id)]);
  return zip(files);
}

// For tests: forget the loaded certificate so a new env is read.
export function resetWallet() {
  identity = undefined;
}
