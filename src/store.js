// Card store on SQLite (built into Node), so cards survive restarts.
// On Railway, mount a volume and point DATA_DIR at it (e.g. /data).

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

let db;

function open() {
  if (db) return db;
  const dir = process.env.DATA_DIR || './data';
  const file = dir === ':memory:' ? ':memory:' : join(dir, 'hello-tag.db');
  if (file !== ':memory:') mkdirSync(dir, { recursive: true });
  db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS cards (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    -- One row per person, channel and day: only the hashed id, never a number or a message.
    CREATE TABLE IF NOT EXISTS visits (
      person TEXT NOT NULL,
      channel TEXT NOT NULL,
      day TEXT NOT NULL,
      first_at TEXT NOT NULL,
      last_at TEXT NOT NULL,
      messages INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (person, channel, day)
    );
    -- Unfinished chats, so a restart or deploy in the middle of one doesn't lose it. Deleted after 2 hours.
    CREATE TABLE IF NOT EXISTS chats (
      key TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    -- How many cards were made per day and channel. Cards themselves are deleted after CARD_TTL_DAYS,
    -- so the owner's numbers come from here.
    CREATE TABLE IF NOT EXISTS cards_made (
      day TEXT NOT NULL,
      channel TEXT NOT NULL,
      n INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (day, channel)
    );
  `);
  // Who made each card (hashed sender key), so they can delete their own cards.
  // Kept outside the card JSON so it is never shown anywhere.
  try {
    db.exec('ALTER TABLE cards ADD COLUMN owner TEXT');
  } catch {
    // Column already there.
  }
  // First run with cards_made: count the cards that already exist.
  if (!db.prepare('SELECT 1 FROM cards_made LIMIT 1').get()) {
    const add = db.prepare(
      `INSERT INTO cards_made (day, channel, n) VALUES (?, ?, 1)
       ON CONFLICT (day, channel) DO UPDATE SET n = n + 1`,
    );
    for (const r of db.prepare(`SELECT created_at, COALESCE(json_extract(data, '$.channel'), 'unknown') AS channel FROM cards`).all()) {
      add.run(dayOf(new Date(r.created_at)), r.channel);
    }
  }
  return db;
}

// Cards are deleted this many days after they are made (default 7).
export const cardTtlDays = () => Math.max(1, Math.floor(Number(process.env.CARD_TTL_DAYS)) || 7);
const ttlMs = () => cardTtlDays() * 86_400_000;
export const expiresAt = (card) => new Date(new Date(card.createdAt).getTime() + ttlMs());

// Unfinished chats (keyed by the hashed sender). They last CHAT_TTL_MS after the last message.
const CHAT_TTL_MS = 2 * 3_600_000;
export const chats = {
  get(key) {
    const row = open().prepare('SELECT data, updated_at FROM chats WHERE key = ?').get(key);
    if (!row) return undefined;
    if (Date.now() - new Date(row.updated_at).getTime() > CHAT_TTL_MS) {
      open().prepare('DELETE FROM chats WHERE key = ?').run(key);
      return undefined;
    }
    return JSON.parse(row.data);
  },
  set(key, value) {
    open()
      .prepare('INSERT INTO chats (key, data, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at')
      .run(key, JSON.stringify(value), new Date().toISOString());
  },
  delete(key) {
    open().prepare('DELETE FROM chats WHERE key = ?').run(key);
  },
};

// Delete every card past its time (and old unfinished chats). Returns how many cards.
export function purgeExpiredCards(now = new Date()) {
  open().prepare('DELETE FROM chats WHERE updated_at < ?').run(new Date(now.getTime() - CHAT_TTL_MS).toISOString());
  return purgeCards(now);
}

function purgeCards(now) {
  const cutoff = new Date(now.getTime() - ttlMs()).toISOString();
  return Number(open().prepare('DELETE FROM cards WHERE created_at < ?').run(cutoff).changes);
}

export function createCard({ profile, event, telemetry, channel = null, owner = null }) {
  const id = randomBytes(6).toString('base64url');
  const card = { id, profile, event, telemetry, channel, createdAt: new Date().toISOString() };
  open()
    .prepare('INSERT INTO cards (id, data, created_at, owner) VALUES (?, ?, ?, ?)')
    .run(id, JSON.stringify(card), card.createdAt, owner);
  open()
    .prepare(
      `INSERT INTO cards_made (day, channel, n) VALUES (?, ?, 1)
       ON CONFLICT (day, channel) DO UPDATE SET n = n + 1`,
    )
    .run(dayOf(new Date(card.createdAt)), channel ?? 'unknown');
  return card;
}

export function getCard(id) {
  const row = open().prepare('SELECT data FROM cards WHERE id = ?').get(id);
  if (!row) return null;
  const card = JSON.parse(row.data);
  // Past its time but not purged yet: delete it now.
  if (expiresAt(card) <= new Date()) {
    open().prepare('DELETE FROM cards WHERE id = ?').run(id);
    return null;
  }
  return card;
}

// The card this sender made most recently, if it was made in the last `withinMs`.
export function recentCardBy(owner, withinMs) {
  if (!owner) return null;
  const row = open()
    .prepare('SELECT data FROM cards WHERE owner = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 1')
    .get(owner, new Date(Date.now() - withinMs).toISOString());
  return row ? JSON.parse(row.data) : null;
}

export function saveCardProfile(id, profile) {
  const card = getCard(id);
  if (!card) return null;
  card.profile = profile;
  open().prepare('UPDATE cards SET data = ? WHERE id = ?').run(JSON.stringify(card), id);
  return card;
}

// "DELETE MY CARDS": remove every card this sender made. Returns how many.
export function deleteCardsBy(owner) {
  if (!owner) return 0;
  return Number(open().prepare('DELETE FROM cards WHERE owner = ?').run(owner).changes);
}

// Days are counted in the owner's time zone (Japan by default).
const zone = () => process.env.STATS_TIMEZONE || 'Asia/Tokyo';
export function dayOf(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function recordVisit(person, channel, now = new Date()) {
  const at = now.toISOString();
  open()
    .prepare(
      `INSERT INTO visits (person, channel, day, first_at, last_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (person, channel, day) DO UPDATE SET last_at = excluded.last_at, messages = messages + 1`,
    )
    .run(person, channel, dayOf(now), at, at);
}

// Numbers for the owner's /admin page.
export function stats(days = 7) {
  const d = open();
  const today = dayOf();
  const people = (where = '', ...args) =>
    Object.fromEntries(
      d.prepare(`SELECT channel, COUNT(DISTINCT person) AS n FROM visits ${where} GROUP BY channel`)
        .all(...args)
        .map((r) => [r.channel, r.n]),
    );
  const cardsBy = Object.fromEntries(
    d.prepare('SELECT channel, SUM(n) AS n FROM cards_made GROUP BY channel').all().map((r) => [r.channel, r.n]),
  );
  const cardsOn = (day) => d.prepare('SELECT COALESCE(SUM(n), 0) AS n FROM cards_made WHERE day = ?').get(day).n;
  const daily = [];
  for (let i = 0; i < days; i++) {
    const day = dayOf(new Date(Date.now() - i * 86_400_000));
    daily.push({ day, people: people('WHERE day = ?', day), cards: cardsOn(day) });
  }
  const last = d.prepare('SELECT MAX(last_at) AS at, SUM(messages) AS messages FROM visits').get();
  return {
    today,
    people: people(),
    peopleToday: people('WHERE day = ?', today),
    cards: cardsBy,
    cardsTotal: Object.values(cardsBy).reduce((a, b) => a + b, 0),
    messages: last.messages ?? 0,
    lastAt: last.at ?? null,
    countingSince: d.prepare('SELECT MIN(first_at) AS at FROM visits').get().at ?? null,
    daily,
  };
}

// For tests: close so another process (or a fresh open) can read the file.
export function closeStore() {
  db?.close();
  db = undefined;
}
