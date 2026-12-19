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
  `);
  return db;
}

export function createCard({ profile, event, telemetry }) {
  const id = randomBytes(6).toString('base64url');
  const card = { id, profile, event, telemetry, createdAt: new Date().toISOString() };
  open()
    .prepare('INSERT INTO cards (id, data, created_at) VALUES (?, ?, ?)')
    .run(id, JSON.stringify(card), card.createdAt);
  return card;
}

export function getCard(id) {
  const row = open().prepare('SELECT data FROM cards WHERE id = ?').get(id);
  return row ? JSON.parse(row.data) : null;
}

// For tests: close so another process (or a fresh open) can read the file.
export function closeStore() {
  db?.close();
  db = undefined;
}
