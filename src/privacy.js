// Raw phone numbers never leave this module: everything else sees a hash.

import { createHmac } from 'node:crypto';

const secret = () => process.env.HASH_SECRET || 'dev-only-hash-secret';

// u_<24 hex>, the format Merry Shipmas expects for hashed_person_id.
export function hashPerson(handle) {
  return `u_${createHmac('sha256', secret()).update(String(handle)).digest('hex').slice(0, 24)}`;
}

// For the public mirror: no emails, phone numbers, profile links, handles or card links.
export function redact(text) {
  return String(text ?? '')
    .replace(/https?:\/\/[^\s]*\/p\/[\w-]+[^\s]*/gi, '[card link]')
    .replace(/(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com|x\.com|twitter\.com|instagram\.com|github\.com)\/[^\s,;]*/gi, '[profile link]')
    .replace(/(^|[\s(])@[A-Za-z0-9_.]{2,}/g, '$1[handle]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '[phone]');
}

// Report a real Linq user to Merry Shipmas once per person per process.
const reported = new Set();

export async function reportUser(personId) {
  const key = process.env.MS_INGEST_KEY;
  const projectId = process.env.MS_PROJECT_ID;
  if (!key || !projectId || reported.has(personId)) return;
  reported.add(personId);
  try {
    const res = await fetch('https://app.merryshipmas.com/api/v1/public/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-MS-Ingest-Key': key },
      body: JSON.stringify({ project_id: projectId, channel: 'linq', hashed_person_id: personId }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch (err) {
    reported.delete(personId);
    console.error('User report failed:', err.message);
  }
}
