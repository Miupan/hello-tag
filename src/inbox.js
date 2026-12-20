// Glue between channels (Linq webhook, web tester) and the brain.

import { handleMessage } from './brain.js';
import { recordTurn } from './turns.js';
import { recordVisit } from './store.js';
import { hashPerson, reportUser } from './privacy.js';
import { parseInbound, sendParts, startTyping } from './linq.js';
import { allow, perMinute, SLOW_DOWN } from './limits.js';

// One person's messages are answered one at a time, in the order they came. iMessage sends the
// links in a reply as messages of their own; they must not be read while the card is being made.
const queues = new Map();
function inOrder(person, job) {
  const next = (queues.get(person) ?? Promise.resolve()).catch(() => {}).then(job);
  queues.set(person, next);
  next.finally(() => queues.get(person) === next && queues.delete(person)).catch(() => {});
  return next;
}

async function converse(channel, person, text, publicUrl) {
  const started = performance.now();
  try {
    recordVisit(person, channel);
  } catch (err) {
    console.error('Counting visit failed:', err.message);
  }
  const out = await handleMessage(`${channel}:${person}`, text, publicUrl);
  if (!out.replies.length) return out; // a stray comma between links: nothing to say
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
  const person = hashPerson(`web:${browserId}`);
  return inOrder(`web:${person}`, () => converse('web', person, text, publicUrl));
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
  reportUser(person);
  startTyping(msg.chatId);
  // Answer and send in order, so a late link's reply never lands between the card's two messages.
  const done = inOrder(`linq:${person}`, async () => {
    try {
      const out = await converse('linq', person, msg.text, publicUrl);
      if (!out.replies.length) return;
      await deliver(msg.chatId, out, msg.eventId);
    } catch (err) {
      console.error('Linq reply failed:', err.message);
      await sendParts(msg.chatId, [
        { type: 'text', value: 'Sorry, something went wrong on my side. Please try again.' },
      ]).catch(() => {});
    }
  });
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
