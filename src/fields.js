// The fixed menu of profile fields. The AI may only pick from LINK_FIELDS;
// code (not the AI) turns raw answers into safe, canonical links.

export const LINK_FIELDS = ['linkedin', 'x', 'instagram', 'github', 'website'];
export const DEFAULT_FIELDS = ['linkedin', 'x'];

// What goes above the name on the card:
//   work     -> "Role · Company" (students: "Student · University")
//   creative -> what they do, e.g. "Illustrator"
//   social   -> "HELLO, I'M"
export const EVENT_KINDS = ['work', 'creative', 'social'];

export function kindFromTheme(theme) {
  if (theme === 'creative') return 'creative';
  if (theme === 'fun') return 'social';
  return 'work';
}

// How the bot asks for each field.
export const ASK_LABELS = {
  name: 'your name',
  role: 'your role and company',
  current: "what you're working on",
  linkedin: 'your LinkedIn',
  x: 'your X handle',
  instagram: 'your Instagram',
  github: 'your GitHub',
  website: 'your website',
};

// Button text on the card.
export const BUTTON_LABELS = {
  linkedin: 'LinkedIn',
  x: 'X',
  instagram: 'Instagram',
  github: 'GitHub',
  website: 'Website',
};

// Keep 1-2 known fields, in order, no duplicates.
export function pickFields(fields) {
  const picked = [...new Set((fields ?? []).filter((f) => LINK_FIELDS.includes(f)))];
  return picked.length ? picked.slice(0, 2) : [...DEFAULT_FIELDS];
}

const HANDLE = /^@?([A-Za-z0-9_.-]{1,40})$/;

function handleOrPath(raw, hosts) {
  const v = String(raw).trim();
  const h = v.match(HANDLE);
  if (h) return h[1];
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (!hosts.includes(host)) return null;
    return u.pathname.split('/').filter(Boolean);
  } catch {
    return null;
  }
}

const seg = (s) => (s && /^[A-Za-z0-9_.-]{1,100}$/.test(s) ? s : null);

// Returns a canonical https URL, or null when the value is not usable.
export function normalizeLink(type, raw) {
  if (!raw) return null;
  switch (type) {
    case 'linkedin': {
      const r = handleOrPath(raw, ['linkedin.com']);
      if (typeof r === 'string') return `https://www.linkedin.com/in/${r}`;
      if (r && ['in', 'company'].includes(r[0]) && seg(r[1])) {
        return `https://www.linkedin.com/${r[0]}/${r[1]}`;
      }
      return null;
    }
    case 'x': {
      const r = handleOrPath(raw, ['x.com', 'twitter.com']);
      const h = typeof r === 'string' ? r : seg(r?.[0]);
      return h ? `https://x.com/${h}` : null;
    }
    case 'instagram': {
      const r = handleOrPath(raw, ['instagram.com']);
      const h = typeof r === 'string' ? r : seg(r?.[0]);
      return h ? `https://www.instagram.com/${h}` : null;
    }
    case 'github': {
      const r = handleOrPath(raw, ['github.com']);
      const h = typeof r === 'string' ? r : seg(r?.[0]);
      return h ? `https://github.com/${h}` : null;
    }
    case 'website': {
      const v = String(raw).trim();
      try {
        const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
        if (!['http:', 'https:'].includes(u.protocol) || !u.hostname.includes('.')) return null;
        return u.href;
      } catch {
        return null;
      }
    }
    default:
      return null;
  }
}
