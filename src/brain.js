// The conversation:
//   START (or HELLO) -> ask for event link
//   link  -> read event (Nebius #1), ask for name, current work and 1-2 links
//   answer -> sort it (Nebius #2), make the card, reply with QR + page URL
// Same brain serves the Linq webhook and POST /api/brain (web tester).

import { findUrl, readEvent, describeEvent } from './event.js';
import { parseProfile, looksLikeName, mergeProfiles, KNOWN_HOSTS } from './profile.js';
import { BUTTON_LABELS, normalizeLink } from './fields.js';
import { warmCardImage, forgetCardImage } from './cardimage.js';
import { createCard, deleteCardsBy, cardTtlDays, chats, recentCardBy, saveCardProfile } from './store.js';

// senderKey -> { step: 'answer' | 'name' | 'eventName', event, telemetry, partial? }
// Kept in the database, so a restart or deploy mid-chat doesn't lose the event.
const sessions = chats;

// Links that are someone's profile, never an event page.
const PROFILE_HOSTS =
  /(^|\.)(linkedin\.com|x\.com|twitter\.com|instagram\.com|github\.com|facebook\.com|threads\.net|tiktok\.com|youtube\.com|bsky\.app|behance\.net|dribbble\.com)$/i;

// Is this link the event, or part of a profile answer ("Mei, designer at Acme, https://mei.design")?
export function isEventLink(msg, url) {
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  if (PROFILE_HOSTS.test(host)) return false;
  const rest = msg.replace(url, ' ');
  // A profile answer lists several things, or a handle.
  return (rest.match(/,/g) ?? []).length < 2 && !/(^|\s)@\w/.test(rest);
}

// iMessage sends the links in "Mei, designer, https://a.com, https://b.com" as messages of their own,
// sometimes seconds after the text (each waits for its preview). Links that come alone, soon after
// a card was made, are added to that card. No AI call: the link type comes from the address.
const LATE_LINK_MS = 3 * 60_000;
const MAX_LINKS = 5;
const LINK_RE = /(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/[^\s,;]*)?/gi;

// The links in a message that holds nothing else (punctuation aside), or null.
function linksOnly(msg) {
  const found = msg.match(LINK_RE) ?? [];
  const rest = msg.replace(LINK_RE, ' ').replace(/[\s,.;:!?、。・|/-]+/g, '');
  return rest ? null : found.map((raw) => raw.replace(/[.,;:!?)\]]+$/, ''));
}

function addLateLinks(card, raws) {
  const p = card.profile;
  const links = [...(p.links ?? [])];
  const added = [];
  for (const raw of raws) {
    let host;
    try {
      host = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.replace(/^www\./, '');
    } catch {
      continue;
    }
    const type = KNOWN_HOSTS[host] ?? 'website';
    const url = normalizeLink(type, raw);
    if (!url || links.length >= MAX_LINKS || links.some((l) => l.url === url)) continue;
    links.push({ type, url });
    added.push(host);
  }
  if (!added.length) return [];
  saveCardProfile(card.id, { ...p, links, main: p.main ?? links[0].type });
  forgetCardImage(card.id);
  return added;
}

const PROFILE_TOO_SOON = "That looks like your profile. First, send me the link to the event you're going to.";
const NAME_FIRST = "Thanks! First, what's the event called? Just its name, and I'll ask about you next.";

const ASK_LINK = "Hi, I'm Hello Tag. Send me the link to the event you're going to.";

function listJoin(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

const ROLE_ASK = {
  work: "Role and company (if you're a student, your university)",
  creative: 'What you do (e.g. illustrator, photographer)',
};

// Example answers use a fictional person.
const EXAMPLE = {
  work: ['Mei Tanaka', 'Product Designer at Acme', 'building an AI onboarding tool'],
  creative: ['Mei Tanaka', 'illustrator', 'a picture book about cats'],
  social: ['Mei Tanaka', null, 'cosplaying a space pirate'],
};

const EXAMPLE_LINK = {
  linkedin: 'linkedin.com/in/meitanaka',
  x: 'X @mei',
  instagram: 'Instagram @mei.tanaka',
  github: 'github.com/meitanaka',
  website: 'mei.dev',
};

function askFor(event) {
  const kind = EXAMPLE[event.kind] ? event.kind : 'work';
  const [name, role, current] = EXAMPLE[kind];
  return [
    'Send me in one message:',
    '• Your name',
    ...(ROLE_ASK[kind] ? [`• ${ROLE_ASK[kind]}`] : []),
    "• What you're working on",
    `• ${listJoin(event.fields.map((f) => BUTTON_LABELS[f]))}`,
    `For example: ${[name, role, current, ...event.fields.map((f) => EXAMPLE_LINK[f])].filter(Boolean).join(', ')}`,
  ].join('\n');
}

// Sent with the finished card: what to do with it, in the event's own spirit.
export const DONE = {
  work: "Done! Here's your card. Show it to the people you meet and grow your network.",
  creative: "Done! Here's your card. Show it to the creators you meet and grow your circle.",
  social: "Done! Here's your card. Show it to the people you meet and make new friends.",
};

const ASK_EVENT_NAME =
  "That page didn't let me in. What's the event called? A few words about it help too, " +
  'e.g. "Frieze London, an art fair".';

function startAnswer(senderKey, event) {
  sessions.set(senderKey, { step: 'answer', event, telemetry: [] });
  const vibe = event.vibe ? ` Looks like ${event.vibe}.` : '';
  return {
    replies: [`Got it: "${event.eventName}".${vibe}\n${askFor(event)}`],
    telemetry: event.telemetry ? [event.telemetry] : [],
  };
}

// What the landing page's button puts in the message box. The note tells people
// they can send it as it is; the bot treats the whole text as a fresh start.
// START is the keyword the Linq challenge asks for; HELLO also works, as do the button texts.
export { START_WORD, START_TEXT } from './start.js';
const squash = (s) => s.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
const STARTERS = new Set(['hello', 'start', 'hello send as is no need to edit', 'start send as is no need to edit']);
const isStart = (msg) => STARTERS.has(squash(msg));
const isDelete = (msg) => squash(msg) === 'delete my cards' || squash(msg) === 'delete my card';
const deleted = (n) =>
  n > 0
    ? `Deleted ${n === 1 ? 'your card' : `your ${n} cards`}. ${n === 1 ? 'Its link no longer works' : 'Their links no longer work'}.`
    : "I couldn't find any cards made from here. Cards made on or before Dec 20, 2026 can be removed on request: see hello-tag.up.railway.app/privacy";

// What the public live mirror shows instead of the person's own words.
// Only keywords, the event page and the event's name are shown as sent;
// anything that may hold personal details is described, never quoted.
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export function describeProfile(p) {
  const parts = [
    p?.name && 'name',
    p?.role && 'role',
    p?.current && "what they're working on",
    p?.links?.length ? plural(p.links.length, 'link') : null,
  ].filter(Boolean);
  return `[profile answer: ${parts.join(', ') || 'no details found'}]`;
}

function mirrorOf(msg, step, out) {
  if (isStart(msg) || isDelete(msg)) return msg;
  if (out.addedLinks) return `[${plural(out.addedLinks, 'link')} added to the card]`;
  if (out.ignored) return '[message]';
  const url = findUrl(msg);
  if (url && (!step || step === 'link' || step === 'eventName') && isEventLink(msg, url)) {
    try {
      const u = new URL(url);
      return `${u.host}${u.pathname === '/' ? '' : u.pathname}`; // no query string or fragment
    } catch {
      return '[event link]';
    }
  }
  if (step === 'eventName') return msg; // the event's name, as they told it
  if (step === 'answer' || step === 'name') return out.card ? describeProfile(out.card.profile) : (out.partial ? describeProfile(out.partial) : '[profile answer]');
  return '[message]';
}

export async function handleMessage(senderKey, text, publicUrl) {
  const step = sessions.get(senderKey)?.step;
  const out = await respond(senderKey, text, publicUrl);
  const mirror = mirrorOf(String(text ?? '').trim(), step, out);
  delete out.partial;
  delete out.ignored;
  delete out.addedLinks;
  return { ...out, mirror };
}

async function respond(senderKey, text, publicUrl) {
  const msg = String(text ?? '').trim();
  const session = sessions.get(senderKey);
  const url = findUrl(msg);

  // Delete everything this sender made, at any point in the chat.
  if (isDelete(msg)) {
    sessions.delete(senderKey);
    return { replies: [deleted(deleteCardsBy(senderKey))] };
  }

  // Links that trail a reply we already made a card from: add them to that card.
  if (!session) {
    const raws = linksOnly(msg);
    const recent = raws && recentCardBy(senderKey, LATE_LINK_MS);
    if (recent) {
      if (!raws.length) return { replies: [], ignored: true }; // the comma between two links
      const added = addLateLinks(recent, raws);
      if (added.length) {
        return {
          replies: [`Your card is updated: ${plural(added.length, 'link')} added. Tap the card link I sent first to see it. (A card for another event? Send START first.)`],
          addedLinks: added.length,
        };
      }
      return { replies: [], ignored: true }; // already on the card (or the card is full)
    }
  }

  // START (or anything before a session exists) asks for the link.
  if (isStart(msg) || (!session && !url)) {
    sessions.delete(senderKey);
    return { replies: [ASK_LINK] };
  }

  // A profile link before we know the event: don't read it as the event.
  if (url && (!session || session.step === 'link' || session.step === 'eventName') && !isEventLink(msg, url)) {
    return { replies: [session?.step === 'eventName' ? NAME_FIRST : PROFILE_TOO_SOON] };
  }

  // A link while waiting for one (or instead of the event's name): read the event.
  if (url && (!session || session.step === 'link' || session.step === 'eventName')) {
    let event;
    try {
      event = await readEvent(url);
    } catch (err) {
      // The page refused us or could not be reached: ask what the event is instead.
      console.error('Reading event failed:', err.message);
      sessions.set(senderKey, { step: 'eventName', url });
      return { replies: [ASK_EVENT_NAME] };
    }
    return startAnswer(senderKey, event);
  }

  // The page could not be opened, so they told us the event's name.
  if (session?.step === 'eventName') {
    return startAnswer(senderKey, await describeEvent(session.url, msg));
  }

  // The one-message answer (or the follow-up with just the name).
  if (session?.step === 'answer' || session?.step === 'name') {
    let profile;
    let telemetry = null;
    if (session.step === 'name' && looksLikeName(msg)) {
      // They answered "What name should go on your tag?" with just a name.
      profile = { ...session.partial, name: msg.trim() };
    } else {
      try {
        ({ profile, telemetry } = await parseProfile(msg, session.event.fields, session.event.kind));
      } catch (err) {
        console.error("Reading answer failed:", err.message);
        return { replies: ['Sorry, I had trouble reading that. Could you send it again?'] };
      }
      if (session.partial) profile = mergeProfiles(session.partial, profile);
    }
    if (telemetry) session.telemetry.push(telemetry);

    if (!profile.name) {
      // Keep what we understood and only ask for the missing name.
      session.step = 'name';
      session.partial = profile;
      sessions.set(senderKey, session);
      return { replies: ['Almost done. What name should go on your tag?'], telemetry: telemetry ? [telemetry] : [], partial: profile };
    }

    const card = createCard({
      profile,
      channel: senderKey.split(':')[0],
      owner: senderKey,
      event: session.event,
      telemetry: [session.event.telemetry, ...session.telemetry].filter(Boolean),
    });
    sessions.delete(senderKey);
    warmCardImage(card, publicUrl);
    const cardUrl = `${publicUrl}/p/${card.id}`;
    return {
      replies: [`${DONE[session.event.kind] ?? DONE.work} It stays up for ${cardTtlDays()} days.`, cardUrl],
      media: [`${cardUrl}/card.png`],
      telemetry: telemetry ? [telemetry] : [],
      card,
    };
  }

  return { replies: [ASK_LINK] };
}
