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
  `);
  // Who made each card (hashed sender key), so they can delete their own cards.
  // Kept outside the card JSON so it is never shown anywhere.
  try {
    db.exec('ALTER TABLE cards ADD COLUMN owner TEXT');
  } catch {
    // Column already there.
  }
  return db;
}

export function createCard({ profile, event, telemetry, channel = null, owner = null }) {
  const id = randomBytes(6).toString('base64url');
  const card = { id, profile, event, telemetry, channel, createdAt: new Date().toISOString() };
  open()
    .prepare('INSERT INTO cards (id, data, created_at, owner) VALUES (?, ?, ?, ?)')
    .run(id, JSON.stringify(card), card.createdAt, owner);
  return card;
}

export function getCard(id) {
  const row = open().prepare('SELECT data FROM cards WHERE id = ?').get(id);
  return row ? JSON.parse(row.data) : null;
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
    d.prepare(`SELECT COALESCE(json_extract(data, '$.channel'), 'unknown') AS channel, COUNT(*) AS n FROM cards GROUP BY 1`)
      .all()
      .map((r) => [r.channel, r.n]),
  );
  const recentCards = d
    .prepare('SELECT created_at FROM cards WHERE created_at >= ?')
    .all(new Date(Date.now() - (days + 1) * 86_400_000).toISOString())
    .map((r) => dayOf(new Date(r.created_at)));
  const daily = [];
  for (let i = 0; i < days; i++) {
    const day = dayOf(new Date(Date.now() - i * 86_400_000));
    daily.push({ day, people: people('WHERE day = ?', day), cards: recentCards.filter((x) => x === day).length });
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
