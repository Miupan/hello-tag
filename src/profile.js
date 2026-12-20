// Turn the user's one free-form answer into card fields.
// Nebius sorts the text; code validates every link afterwards.
// Up to 5 links. The main link is the first of the event's asked fields that
// the person actually gave; otherwise the first link they gave.

import { nebiusReady, parseProfileWithNebius } from './nebius.js';
import { LINK_FIELDS, normalizeLink } from './fields.js';

export const KNOWN_HOSTS = {
  'linkedin.com': 'linkedin',
  'x.com': 'x',
  'twitter.com': 'x',
  'instagram.com': 'instagram',
  'github.com': 'github',
};

const NAME_ALIASES = {
  linkedin: 'linkedin',
  x: 'x',
  twitter: 'x',
  instagram: 'instagram',
  insta: 'instagram',
  ig: 'instagram',
  github: 'github',
  website: 'website',
  site: 'website',
};

// Rule-based fallback, only used without Nebius.
function fallbackParse(message, asked) {
  let rest = String(message);
  const links = {};
  const excluded = [];

  // "no X", "skip Instagram", "don't include GitHub", "not on LinkedIn"
  const exclRe =
    /\b(?:no|skip|without|not on|don'?t (?:include|add|show))\s+(linkedin|x|twitter|instagram|insta|ig|github|website|site)\b[^\n,.;]*/gi;
  for (const m of rest.matchAll(exclRe)) excluded.push(NAME_ALIASES[m[1].toLowerCase()]);
  rest = rest.replace(exclRe, ' ');

  // URLs and bare domains.
  const urlRe = /(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s,;]*)?/gi;
  for (const m of rest.matchAll(urlRe)) {
    const raw = m[0];
    let host;
    try {
      host = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.replace(/^www\./, '');
    } catch {
      continue;
    }
    const type = KNOWN_HOSTS[host] ?? 'website';
    if (!links[type]) links[type] = raw;
    rest = rest.replace(raw, ' ');
  }

  // Bare @handles go to the asked handle fields first, then X.
  const handleFields = [...asked, 'x'].filter((f) => ['x', 'instagram', 'github'].includes(f));
  for (const m of rest.matchAll(/(^|\s)@([A-Za-z0-9_.]{1,40})\b/g)) {
    const field = handleFields.find((f) => !links[f] && !excluded.includes(f));
    if (field) links[field] = m[2];
    rest = rest.replace(`@${m[2]}`, ' ');
  }

  const lines = rest
    .split(/\n|;/)
    .map((l) => l.replace(/\s+/g, ' ').replace(/^[\s,.-]+|[\s,.-]+$/g, ''))
    .filter(Boolean);
  const [, ...more] = lines.join(', ').split(/\s*,\s*/);
  return { name: firstField(lines.join(', ')), current: more.join(', ') || null, links, excluded };
}

// We ask for the name first, so the first comma-separated part is the name.
// Used when the model leaves the name out, so we don't ask for it again.
export function firstField(message) {
  const fields = String(message ?? '')
    .split(/[,\n;]/)
    .map((f) => f.replace(/^[\s"'-]+|[\s"'.!-]+$/g, ''))
    .filter((f) => f && !/^(?:hi|hello|hey|yo|hiya)(?: there)?$/i.test(f))
    // Leftovers once links are taken out ("X", "LinkedIn and"), never a name.
    .filter((f) => !/^(?:(?:and|or|on|my|x|twitter|linkedin|instagram|insta|ig|github|website|site|handles?|is|are)\b\s*)+$/i.test(f));
  const first = fields[0] ?? '';
  if (!looksLikeName(first) || /\.[a-z]{2,}(\/|$)/i.test(first) || /\d{3}/.test(first)) return null;
  // "Hi", "my name is Aki" -> "Aki"
  return first.replace(/^(?:hi|hello|hey)[\s!]+/i, '').replace(/^(?:i'?m|i am|my name is|my name's|name is|name:|this is)\s*/i, '').trim() || null;
}

// A name is short. A sentence in the name slot means we misread the answer,
// so we ask for the name instead of printing the sentence on a card.
export function looksLikeRole(s) {
  const v = String(s ?? '').trim();
  return Boolean(v) && v.length <= 48 && !/[\n@]|https?:/i.test(v);
}

export function looksLikeName(s) {
  const v = String(s ?? '').trim();
  return Boolean(v) && v.length <= 40 && v.split(/\s+/).length <= 6 && !/[\n@]|https?:/i.test(v);
}

// Combine an earlier partial answer with a newer one (newer values win).
export function mergeProfiles(older, newer) {
  const excluded = [...new Set([...(older.excluded ?? []), ...(newer.excluded ?? [])])];
  const byType = new Map([...older.links, ...newer.links].map((l) => [l.type, l]));
  for (const e of excluded) byType.delete(e);
  const main = [newer.main, older.main].find((t) => t && byType.has(t)) ?? byType.keys().next().value ?? null;
  const links = main ? [byType.get(main), ...[...byType.values()].filter((l) => l.type !== main)] : [];
  return {
    name: newer.name || older.name || null,
    role: newer.role || older.role || null,
    current: newer.current || older.current || null,
    links: links.slice(0, 5),
    main,
    excluded,
  };
}

export async function parseProfile(message, asked, kind = 'work') {
  let raw;
  let telemetry = null;

  if (nebiusReady()) {
    try {
      const out = await parseProfileWithNebius(message, asked, kind);
      raw = out.json;
      telemetry = out.telemetry;
    } catch (err) {
      // Never stop the conversation because the model failed.
      console.error('Nebius profile step failed, using fallback:', err.message);
    }
  }
  raw ??= fallbackParse(message, asked);

  const excluded = new Set((raw.excluded ?? []).filter((f) => LINK_FIELDS.includes(f)));
  const links = {};
  for (const f of LINK_FIELDS) {
    if (excluded.has(f)) continue;
    const url = normalizeLink(f, raw.links?.[f]);
    if (url) links[f] = url;
  }

  const given = Object.keys(links);
  const main = asked.find((f) => links[f]) ?? given[0] ?? null;
  const order = main ? [main, ...given.filter((f) => f !== main)] : given;

  const name = looksLikeName(raw.name) ? String(raw.name).trim() : firstField(message);
  let role = kind !== 'social' && looksLikeRole(raw.role) ? String(raw.role).trim() : null;
  // The model sometimes files a one-word name as the role.
  if (role && name && role.toLowerCase() === name.toLowerCase()) role = null;

  return {
    profile: {
      name,
      role,
      current: String(raw.current || '').trim().slice(0, 140) || null,
      links: order.slice(0, 5).map((type) => ({ type, url: links[type] })),
      main,
      excluded: [...excluded],
    },
    telemetry,
  };
}
