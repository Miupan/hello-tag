// Read an event page: what the event is, its vibe, which links to ask for,
// and its brand colour. Nebius does the reading when configured; otherwise we
// fall back to the page title and defaults, and say so (no fake telemetry).

import net from 'node:net';
import { lookup } from 'node:dns/promises';
import { nebiusReady, analyzeEventWithNebius } from './nebius.js';
import { pickFields, EVENT_KINDS, kindFromTheme } from './fields.js';
import { parseCssColor, usableBrandColor } from './color.js';

const THEMES = ['business', 'tech', 'creative', 'fun'];

export function findUrl(text) {
  const m = String(text).match(/https?:\/\/[^\s<>"']+/i);
  return m ? m[0] : null;
}

function decodeEntities(s) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

// All <meta> tags as {name|property: content}, attribute order independent.
function metaTags(html) {
  const out = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs = {};
    for (const [, k, , v1, v2] of tag.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
      attrs[k.toLowerCase()] = v1 ?? v2;
    }
    const key = (attrs.property || attrs.name || '').toLowerCase();
    if (key && attrs.content != null && !(key in out)) out[key] = decodeEntities(attrs.content);
  }
  return out;
}

function titleFallback(html, meta) {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const raw = (meta['og:title'] || title || '').trim();
  return raw ? decodeEntities(raw) : null;
}

function brandColor(meta) {
  for (const key of ['theme-color', 'msapplication-tilecolor']) {
    const hsl = parseCssColor(meta[key]);
    if (usableBrandColor(hsl)) return hsl;
  }
  return null;
}

function htmlToText(html) {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
}

// Anyone can text us a URL, so never fetch our own network.
function isPrivateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 10 || a === 127 || a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return isPrivateAddress(v.slice(7));
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
}

async function assertPublicHost(url) {
  if (process.env.ALLOW_PRIVATE_URLS === '1') return;
  const addrs = await lookup(url.hostname, { all: true });
  if (addrs.some((a) => isPrivateAddress(a.address))) {
    throw new Error('Private addresses are not allowed');
  }
}

export async function readEvent(url) {
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only http(s) links are supported');
  }
  // Follow up to 3 redirects by hand so every hop is checked
  // (event links like lu.ma often redirect).
  let target = parsed;
  let res;
  for (let hop = 0; ; hop++) {
    await assertPublicHost(target);
    res = await fetch(target, {
      redirect: 'manual',
      signal: AbortSignal.timeout(8_000),
      headers: { 'User-Agent': 'HelloTagBot/0.1' },
    });
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      if (hop >= 3) throw new Error('Too many redirects');
      target = new URL(location, target);
      if (!['http:', 'https:'].includes(target.protocol)) throw new Error('Bad redirect');
      continue;
    }
    break;
  }
  if (!res.ok) throw new Error(`Event page HTTP ${res.status}`);
  const html = (await res.text()).slice(0, 300_000);
  const meta = metaTags(html);
  const title = titleFallback(html, meta);
  const brand = brandColor(meta);
  const text = `${title ?? ''}\n${meta['og:description'] ?? ''}\n${htmlToText(html)}`;
  return buildEvent({ url, text, name: title || parsed.hostname, brand });
}

// Some event sites refuse automated visits. Then the attendee tells us the
// event's name (and maybe a few words about it), and we read that instead.
export async function describeEvent(url, description) {
  const said = String(description).replace(/\s+/g, ' ').trim().slice(0, 300);
  const name = said.split(/[,.(–—-]\s|\s[(–—-]\s?/)[0].slice(0, 60) || said.slice(0, 60);
  const text = `The page could not be opened. The attendee describes the event as: "${said}"`;
  return buildEvent({ url, text, name, brand: null, described: true });
}

async function buildEvent({ url, text, name, brand, described = false }) {
  if (nebiusReady()) {
    try {
      const { json, telemetry } = await analyzeEventWithNebius(text, url);
      return {
        url,
        eventName: String(json.eventName || '').trim() || name,
        date: json.date || null,
        place: json.place || null,
        vibe: String(json.vibe || '').trim() || null,
        theme: THEMES.includes(json.theme) ? json.theme : 'business',
        fields: pickFields(json.fields),
        kind: EVENT_KINDS.includes(json.kind) ? json.kind : kindFromTheme(json.theme),
        brand,
        source: described ? 'nebius-described' : 'nebius',
        telemetry,
      };
    } catch (err) {
      // Never stop the conversation because the model failed.
      console.error('Nebius event step failed, using fallback:', err.message);
    }
  }

  return {
    url,
    eventName: name,
    date: null,
    place: null,
    vibe: null,
    theme: 'business',
    fields: pickFields([]),
    kind: 'work',
    brand,
    source: described ? 'described' : 'fallback',
    telemetry: null,
  };
}
