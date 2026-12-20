# Hello Tag

**A profile card for every event, by text.**

Send an event link in iMessage. Hello Tag reads the event, asks one question, and sends back a
profile card made for that event: your role, what you're working on, the right links, and a QR
code to share. No app, no login.

**Try it:** https://hello-tag.up.railway.app/ (tap *Text START on iMessage*, or use *Try it on
the web* with no iPhone).

Built for Merry Shipmas: Linq *One Text Away* challenge, with the Nebius *Run it on open models*
Power-Up.

## How it works

1. **Text `START`.** Hello Tag asks for the event you're going to.
2. **Send the event link.** Hello Tag opens the page and an open model works out the event's name,
   its vibe and what kind of event it is:
   - **work** (conferences, hackathons, startup meetups): the card shows *Role · Company*
   - **creative** (art fairs, design and music events): the card shows what you do, e.g. *Illustrator*
   - **social** (fan conventions, parties, hobby meetups): the card says *HELLO, I'M*

   It also picks the 1 or 2 links that fit (LinkedIn for a career fair, GitHub for a hackathon,
   Instagram for an art fair). If a page blocks bots, Hello Tag asks for the event's name instead.
3. **Answer in one message.** A bulleted question with an example. Name, role (or your university
   if you're a student), what you're working on, and your links. The model sorts the free-form
   answer into fields.
4. **Get your card.** A picture of the card arrives in the chat, with a link to the live card page.
   Show it to the people you meet; one scan of the QR opens your card, and *Add to contacts* saves
   you with your role and where you met.

## Linq (iMessage)

- Signed webhooks in at `POST /webhooks/linq`, checked with the Standard Webhooks signature and
  de-duplicated (Linq delivers at least once). The webhook answers at once; the reply is sent in
  the background. See `src/linq.js` and `src/inbox.js`.
- Replies go out through the Linq API as text, the card picture, and the card link on its own line
  so iMessage shows a preview.
- `npm run linq:subscribe` registers the webhook and saves the signing secret without printing it.

## Nebius Token Factory (open models)

- Model: `openai/gpt-oss-120b`, through the OpenAI-compatible API. See `src/nebius.js`.
- Two calls per card: one reads the event page, one sorts the person's answer into fields.
- The back of every card shows the live model name, latency and tokens per second of those calls.
- If Nebius is unreachable or over the hourly cap, rule-based parsing takes over, so the chat never
  stops.

## The card picture

The picture in the chat is a screenshot of the real card page: a headless Chromium opens it at
iPhone size and photographs the front (`src/cardimage.js`). It starts as soon as the card is made,
so it is ready when Linq fetches it. If Chromium can't start, the bare QR code is sent instead.

## Safety and privacy

- **Reading event pages:** only `http`/`https`, no private or local addresses (checked after DNS
  lookup), at most 3 redirects, 8 second timeout.
- **Untrusted page text:** the event name and vibe are cut to one short line, with links, @handles,
  phone numbers, tags and control characters removed, before they go back into the chat. The model
  is told to ignore instructions inside the page. Everything shown on a card is HTML-escaped.
- **Rate limits:** 10 messages a minute per sender, browser and network address
  (`RATE_LIMIT_PER_MIN`); 300 Nebius calls an hour for the whole app (`NEBIUS_HOURLY_LIMIT`).
- **Privacy:** phone numbers are HMAC-hashed before anything else sees them. The owner's numbers
  page counts people by that hashed id only, behind a password. The public mirror of
  the last 5 turns (`GET /api/turns`) hides phone numbers and emails.

## Run locally

Needs Node 24 or later.

```bash
cp .env.example .env            # fill in your own keys
npm install
npx playwright-core install --only-shell chromium   # for the card picture
npm start                       # http://localhost:3000
npm test                        # fictional data only, no keys needed
```

## Deploy (Railway)

1. New project from this repo. Railway builds the `Dockerfile` (Node plus Chromium's headless shell).
2. Add a volume mounted at `/data` and set `DATA_DIR=/data`.
3. Set the variables from `.env.example`. `PUBLIC_URL` is the Railway domain (https).
4. After the first deploy, run `npm run linq:subscribe` locally, then copy `LINQ_WEBHOOK_SECRET`
   from `.env` to Railway.

## Endpoints

| Path | What |
| --- | --- |
| `GET /` | Landing page: iMessage button, web tester, live redacted mirror |
| `POST /webhooks/linq` | Linq webhook (signed) |
| `POST /api/brain` | Web tester, same bot as iMessage |
| `GET /api/turns` | Last 5 turns, redacted |
| `GET /admin` | Owner's numbers: people and cards per day (off unless `ADMIN_PASSWORD` is set) |
| `GET /api/health` | Health check (`?deep=1` also checks the Nebius key and model) |
| `GET /p/:id` | Card page |
| `GET /p/:id/card.png` | Card picture sent in the chat |
| `GET /p/:id/qr.png` | QR code only |
| `GET /p/:id/contact.vcf` | Add to contacts |
| `GET /p/:id/card.pkpass` | Add to Apple Wallet (off unless `PASS_P12_BASE64` and `PASS_P12_PASSWORD` are set: a Pass Type ID certificate exported from Keychain as .p12, base64) |

Cards are deleted `CARD_TTL_DAYS` (default 7) days after they are made: hourly, and on first open of an old link. Their Wallet passes expire the same day, and the counts on `/admin` are kept.

## Code map

| File | What |
| --- | --- |
| `src/server.js` | HTTP routes |
| `src/brain.js` | The conversation: steps, questions, replies |
| `src/event.js` | Reads event pages safely and cleans what they say |
| `src/nebius.js` | Nebius calls and prompts |
| `src/profile.js` | Sorts the answer into fields, with a rule-based fallback |
| `src/card.js` | Card page and vCard |
| `src/cardimage.js` | Card picture via headless Chromium |
| `src/linq.js`, `src/inbox.js` | Linq webhook, sending, de-duplication |
| `src/limits.js` | Rate limits |
| `src/privacy.js` | Hashing and redaction |
| `src/companion.js` | Landing page |
