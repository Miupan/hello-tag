// Linq iMessage API (raw REST, no SDK).
// Docs: https://docs.linqapp.com/channel/imessage/llms.txt

import { createHmac, timingSafeEqual } from 'node:crypto';

const API_BASE = () => process.env.LINQ_API_BASE || 'https://api.linqapp.com/api/partner/v3';

export function linqReady() {
  return Boolean(process.env.LINQ_API_KEY && process.env.LINQ_WEBHOOK_SECRET);
}

// Standard Webhooks: HMAC-SHA256 over "{id}.{timestamp}.{raw body}",
// key = base64-decoded secret after "whsec_", 5 minute replay window.
export function verifyWebhook(rawBody, headers, secret, nowSec = Math.floor(Date.now() / 1000)) {
  const id = headers['webhook-id'];
  const ts = headers['webhook-timestamp'];
  const sigHeader = headers['webhook-signature'];
  if (!id || !ts || !sigHeader || !secret) return false;
  if (!/^\d+$/.test(ts) || Math.abs(nowSec - Number(ts)) > 300) return false;

  const key = Buffer.from(String(secret).replace(/^whsec_/, ''), 'base64');
  const expected = createHmac('sha256', key).update(`${id}.${ts}.${rawBody}`).digest();

  return String(sigHeader)
    .split(' ')
    .map((s) => s.split(','))
    .some(([version, sig]) => {
      if (version !== 'v1' || !sig) return false;
      const given = Buffer.from(sig, 'base64');
      return given.length === expected.length && timingSafeEqual(given, expected);
    });
}

// Normalise both webhook versions (2026-02-03 and 2025-01-01) to one shape.
export function parseInbound(payload) {
  if (payload?.event_type !== 'message.received') return null;
  const d = payload.data ?? {};

  if (d.chat) {
    return {
      eventId: payload.event_id,
      chatId: d.chat.id,
      from: d.sender_handle?.handle ?? null,
      isMe: Boolean(d.sender_handle?.is_me) || d.direction === 'outbound',
      text: textOf(d.parts),
    };
  }
  return {
    eventId: payload.event_id,
    chatId: d.chat_id,
    from: d.from_handle?.handle ?? d.from ?? null,
    isMe: Boolean(d.is_from_me),
    text: textOf(d.message?.parts),
  };
}

function textOf(parts) {
  return (parts ?? [])
    .filter((p) => p?.type === 'text' && typeof p.value === 'string')
    .map((p) => p.value)
    .join('\n')
    .trim();
}

async function api(method, path, body) {
  const res = await fetch(`${API_BASE()}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.LINQ_API_KEY}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Linq ${method} ${path} -> ${res.status} ${detail.slice(0, 200)}`);
  }
  return res.status === 204 ? null : res.json().catch(() => null);
}

export function sendParts(chatId, parts, idempotencyKey) {
  return api('POST', `/chats/${encodeURIComponent(chatId)}/messages`, {
    message: { parts, ...(idempotencyKey ? { idempotency_key: idempotencyKey } : {}) },
  });
}

export function startTyping(chatId) {
  return api('POST', `/chats/${encodeURIComponent(chatId)}/typing`).catch(() => null);
}
