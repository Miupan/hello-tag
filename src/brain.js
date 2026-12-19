// The conversation:
//   START -> ask for event link
//   link  -> read event (Nebius #1), ask for name, current work and 1-2 links
//   answer -> sort it (Nebius #2), make the card, reply with QR + page URL
// Same brain serves the Linq webhook and POST /api/brain (web tester).

import { findUrl, readEvent } from './event.js';
import { parseProfile, looksLikeName, mergeProfiles } from './profile.js';
import { ASK_LABELS } from './fields.js';
import { createCard } from './store.js';

const sessions = new Map(); // senderKey -> { step: 'answer' | 'name', event, telemetry, partial? }

const ASK_LINK = "Hi, I'm Hello Tag. Send me the link to the event you're going to.";

function listJoin(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

function askFor(event) {
  const items = ['name', ...(event.showRole ? ['role'] : []), 'current', ...event.fields].map((f) => ASK_LABELS[f]);
  return `Please send ${listJoin(items)} in one message.`;
}

export async function handleMessage(senderKey, text, publicUrl) {
  const msg = String(text ?? '').trim();
  const session = sessions.get(senderKey);
  const url = findUrl(msg);

  // START (or anything before a session exists) asks for the link.
  if (/^start$/i.test(msg) || (!session && !url)) {
    sessions.delete(senderKey);
    return { replies: [ASK_LINK] };
  }

  // A link while waiting for one: read the event.
  if (url && (!session || session.step === 'link')) {
    let event;
    try {
      event = await readEvent(url);
    } catch (err) {
      console.error("Reading event failed:", err.message);
      return { replies: ["I couldn't open that link. Can you send the event page URL again?"] };
    }
    sessions.set(senderKey, { step: 'answer', event, telemetry: [] });
    const vibe = event.vibe ? ` Looks like ${event.vibe}.` : '';
    return {
      replies: [`Got it: "${event.eventName}".${vibe} ${askFor(event)}`],
      telemetry: event.telemetry ? [event.telemetry] : [],
    };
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
        ({ profile, telemetry } = await parseProfile(msg, session.event.fields, session.event.showRole));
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
      return { replies: ['Almost done. What name should go on your tag?'], telemetry: telemetry ? [telemetry] : [] };
    }

    const card = createCard({
      profile,
      event: session.event,
      telemetry: [session.event.telemetry, ...session.telemetry].filter(Boolean),
    });
    sessions.delete(senderKey);
    const cardUrl = `${publicUrl}/p/${card.id}`;
    return {
      replies: ['Done! Show this QR at the event.', cardUrl],
      media: [`${cardUrl}/qr.png`],
      telemetry: telemetry ? [telemetry] : [],
      card,
    };
  }

  return { replies: [ASK_LINK] };
}
