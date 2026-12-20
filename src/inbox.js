// Glue between channels (Linq webhook, web tester) and the brain.

import { handleMessage } from './brain.js';
import { recordTurn } from './turns.js';
import { recordVisit, chats } from './store.js';
import { hashPerson, reportUser } from './privacy.js';
import { parseInbound, sendParts, startTyping } from './linq.js';
import { allow, perMinute, SLOW_DOWN } from './limits.js';

async function converse(channel, person, text, publicUrl) {
  const started = performance.now();
  try {
    recordVisit(person, channel);
  } catch (err) {
    console.error('Counting visit failed:', err.message);
  }
  const out = await handleMessage(`${channel}:${person}`, text, publicUrl);
  recordTurn({
    channel,
    person,
    inbound: out.mirror ?? '[message]',
    replies: out.replies,
    latencyMs: Math.round(performance.now() - started),
  });
  return out;
}

export function converseWeb(browserId, text, publicUrl) {
  return converse('web', hashPerson(`web:${browserId}`), text, publicUrl);
}

// Linq delivers at least once: remember recent event ids.
const seen = new Set();
function firstTime(eventId) {
  if (!eventId) return true;
  if (seen.has(eventId)) return false;
  seen.add(eventId);
  if (seen.size > 5000) seen.delete(seen.values().next().value);
  return true;
}

// iMessage sends "Mei, designer, https://a.com, https://b.com" as separate messages: each link gets
// its own preview bubble, and the text between them comes on its own. While we wait for an answer,
// messages from one person that arrive within MERGE_MS of each other are read as one message.
const mergeMs = () => Number(process.env.MERGE_MS ?? 1500);
const MERGE_STEPS = new Set(['answer', 'name', 'eventName']);
const gathering = new Map(); // person -> { texts, timer, flush }

// Resolves with the joined text for the first message of a burst, or null for the ones merged into it.
function gather(person, text) {
  const open = gathering.get(person);
  if (open) {
    open.texts.push(text);
    clearTimeout(open.timer);
    open.timer = setTimeout(open.flush, mergeMs());
    return Promise.resolve(null);
  }
  if (!MERGE_STEPS.has(chats.get(`linq:${person}`)?.step)) return Promise.resolve(text);
  return new Promise((resolve) => {
    const burst = { texts: [text] };
    burst.flush = () => {
      gathering.delete(person);
      resolve(burst.texts.join(' ').replace(/\s+,/g, ','));
    };
    burst.timer = setTimeout(burst.flush, mergeMs());
    gathering.set(person, burst);
  });
}

// Returns quickly; the reply is sent in the background so the webhook
// answers well inside Linq's 10 second timeout.
export function acceptLinqEvent(payload, publicUrl) {
  const msg = parseInbound(payload);
  if (!msg || msg.isMe || !msg.chatId || !msg.text) return { accepted: false };
  if (!firstTime(msg.eventId)) return { accepted: false, duplicate: true };

  const person = hashPerson(msg.from ?? msg.chatId);
  if (!allow(`linq:${person}`, perMinute(), 60_000)) {
    // Over the limit: tell them once a minute, otherwise stay quiet.
    if (allow(`linq-notice:${person}`, 1, 60_000)) {
      sendParts(msg.chatId, [{ type: 'text', value: SLOW_DOWN }]).catch(() => {});
    }
    return { accepted: false, limited: true };
  }
  const done = (async () => {
    try {
      reportUser(person);
      startTyping(msg.chatId);
      const text = await gather(person, msg.text);
      if (text === null) return; // merged into the message before it
      const out = await converse('linq', person, text, publicUrl);
      await deliver(msg.chatId, out, msg.eventId);
    } catch (err) {
      console.error('Linq reply failed:', err.message);
      await sendParts(msg.chatId, [
        { type: 'text', value: 'Sorry, something went wrong on my side. Please try again.' },
      ]).catch(() => {});
    }
  })();
  return { accepted: true, done };
}

// Linq rejects consecutive text parts, so text is joined into one part.
// The card URL goes in its own message so iMessage shows a rich preview.
async function deliver(chatId, out, eventId) {
  const [first, ...rest] = out.replies;
  const cardUrl = out.card ? rest.pop() : null;
  const text = [first, ...rest].filter(Boolean).join('\n');
  const parts = [{ type: 'text', value: text }];
  for (const url of out.media ?? []) parts.push({ type: 'media', url });

  await sendParts(chatId, parts, eventId ? `${eventId}:1` : undefined);
  if (cardUrl) {
    await sendParts(chatId, [{ type: 'text', value: cardUrl }], eventId ? `${eventId}:2` : undefined);
  }
}
