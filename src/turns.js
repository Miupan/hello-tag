// Last few conversation turns for the public mirror (GET /api/turns).
// Text is redacted; the sender is a short hash, never a phone number.

import { redact } from './privacy.js';

const MAX = 5;
const turns = [];

export function recordTurn({ channel, person, inbound, replies, latencyMs }) {
  turns.push({
    at: new Date().toISOString(),
    channel,
    person: person.slice(0, 8),
    inbound: redact(inbound).slice(0, 300),
    replies: replies.map((r) => redact(r).slice(0, 300)),
    latencyMs,
  });
  while (turns.length > MAX) turns.shift();
}

export const recentTurns = () => [...turns].reverse();
