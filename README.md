# Hello Tag

**A profile card for every event, by text.**

Send an event link in iMessage. Hello Tag reads the event, asks one question, and sends back a
profile card made for that event: your role, what you're working on, the right links, and a QR
code to share. Keep it in Apple Wallet. It's deleted after 7 days. No app, no login.

**Try it:** https://hello-tag.up.railway.app/ (tap *Text START on iMessage*, or *No iMessage? Try
it in your browser*).

Built for Merry Shipmas: Linq *One Text Away* challenge, with the Nebius *Run it on open models*
Power-Up.

## How it works

1. **Text `START`.** The button opens Messages with `START (send as is, no need to edit)` ready to
   send. `HELLO` works too. Hello Tag asks for the event you're going to.
2. **Send the event link.** Hello Tag opens the page and an open model works out the event's name,
   its vibe and what kind of event it is:
   - **work** (conferences, hackathons, startup meetups): the card shows *Role · Company*
   - **creative** (art fairs, design and music events): the card shows what you do, e.g. *Illustrator*
   - **social** (fan conventions, parties, hobby meetups): the card says *HELLO, I'M*

   It also picks the 1 or 2 links that fit (LinkedIn for a career fair, GitHub for a hackathon,
   Instagram for an art fair). If a page blocks bots, Hello Tag asks for the event's name instead.
3. **Answer in one message.** A bulleted question with an example. Name, role (or your university
   if you're a student), what you're working on, and your links. The model sorts the free-form
   answer into fields. Links in this answer are always your profile links, never a new event.
4. **Get your card.** A picture of the card arrives in the chat, with a link to the live card page.
   Show it to the people you meet; one scan of the QR opens your card.

Text `DELETE MY CARDS` at any time to delete every card you made from that phone or browser.

## The card page

- **Front:** event, your role and name, what you're working on, your main link, other link icons,
  and a QR code (*Scan to save my card*).
- **Back:** all links, *Add to contacts* (a vCard with your role and where you met),
  *Add to Apple Wallet* (on iPhone, iPad and Mac), the day the card is deleted, and the model calls
  that made it.
- **Has a back, and shows it:** the card turns over once when it opens, flips with a sideways swipe
  or the *i* button, and skips the motion for people who ask for reduced motion.
- **For the people you meet:** the back ends with *Want a card like this?* and a *Text START on
  iMessage* button (or *try it in your browser*).
- Cards are not listed anywhere and ask search engines not to index them.

## Apple Wallet

`GET /p/:id/card.pkpass` builds a signed Wallet pass (`src/wallet.js`): name, role, event, what
you're working on and the card's QR on the front; all links on the back. Its colour follows the
card's colour, and it expires the day the card is deleted. Signed with the owner's Pass Type ID
certificate and Apple's WWDR G4 intermediate (`assets/pass/`). The pass type and team are read
from the certificate. The button stays hidden until `PASS_P12_BASE64` and `PASS_P12_PASSWORD` are
set.

## Cards last 7 days

Cards are deleted `CARD_TTL_DAYS` (default 7) days after they are made: every hour, and right away
when an old link is opened. The link then shows *This card is no longer available* with a button to
make your own. Wallet passes turn grey the same day. The counts on `/admin` come from a separate
table, so they survive deletion.

## Linq (iMessage)

- Signed webhooks in at `POST /webhooks/linq`, checked with the Standard Webhooks signature and
  de-duplicated (Linq delivers at least once). The webhook answers at once; the reply is sent in
  the background. See `src/linq.js` and `src/inbox.js`.
- Replies go out through the Linq API as text, the card picture, and the card link on its own line
  so iMessage shows a preview.
- iMessage sends a reply like `Mei, designer, https://a.com, https://b.com` as separate messages:
  the text first, then each link on its own once its preview loads, sometimes seconds later.
  Messages from one person are answered one at a time, in order. Links that come alone within
  30 seconds of a card are added to that card (no AI call; the type comes from the address), with a
  short "Your card is updated: 1 link added. Tap the card link I sent first to see it." reply. A lone comma between them is ignored.
- Unfinished chats are kept in the database for up to 2 hours, so a restart or deploy in the middle
  of a chat doesn't lose the event.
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

## The home page

- *Text START on iMessage* button, the number, and the consent line (*By texting START, you agree
  to our Terms and Privacy Policy*). On phones the button stays docked at the bottom.
- *No iMessage? Try it in your browser*: a web preview that runs the same bot (`POST /api/brain`).
- *Live conversations*: the last 5 turns, redacted (see below).
- Wallet and 7 days: two tiles on phones; on computers, a *Keep it in Wallet.* section below the
  demo, where a mini pass drops into a wallet.
- Lays out in two columns on computers.

## Safety and privacy

- **Phone numbers** are HMAC-hashed the moment they arrive (`HASH_SECRET`) and never stored.
- **Live mirror** (`GET /api/turns`): keywords, the event page (host and path, no query) and the
  event's name are shown as sent. A profile answer is never quoted: it shows as
  `[profile answer: name, role, 2 links]`. Anything else shows as `[message]`. Card links, profile
  links, @handles, emails and phone numbers are removed as well.
- **Reading event pages:** only `http`/`https`, no private or local addresses (checked after DNS
  lookup), at most 3 redirects, 8 second timeout.
- **Untrusted page text:** the event name and vibe are cut to one short line, with links, @handles,
  phone numbers, tags and control characters removed, before they go back into the chat. The model
  is told to ignore instructions inside the page. Everything shown on a card is HTML-escaped.
- **Rate limits:** 10 messages a minute per sender, browser and network address
  (`RATE_LIMIT_PER_MIN`); 300 Nebius calls an hour for the whole app (`NEBIUS_HOURLY_LIMIT`).
- **Deleting:** `DELETE MY CARDS`, or automatically after 7 days.
- **Terms** (`/terms`) and **Privacy Policy** (`/privacy`) say what is kept, who handles it and for
  how long.
- **Owner's numbers** (`/admin`): people and cards per day by hashed id only, behind a password,
  with wrong guesses rate-limited.
- **Merry Shipmas user count:** each iMessage user's hashed id is reported with `X-MS-Ingest-Key`
  (`MS_INGEST_KEY`), once per server run, and again on their next message if it failed. The home page loads the Merry Shipmas visit counter when
  `MS_PROJECT_ID` is set.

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

### Settings

| Variable | What |
| --- | --- |
| `PUBLIC_URL`, `PORT`, `DATA_DIR` | Where the app runs and keeps its database |
| `LINQ_API_KEY`, `LINQ_PHONE`, `LINQ_WEBHOOK_SECRET` | Linq iMessage |
| `NEBIUS_API_KEY`, `NEBIUS_BASE_URL`, `NEBIUS_MODEL_ID` | Nebius Token Factory |
| `HASH_SECRET` | Long random string that keys the phone-number hash |
| `ADMIN_PASSWORD`, `STATS_TIMEZONE` | Optional: turns on `/admin`; days counted in this time zone |
| `CARD_TTL_DAYS` | Optional: days a card lasts (default 7) |
| `RATE_LIMIT_PER_MIN`, `NEBIUS_HOURLY_LIMIT` | Optional: limits (defaults 10 and 300) |
| `MS_INGEST_KEY`, `MS_PROJECT_ID` | Optional: Merry Shipmas user reporting and visit counter |
| `PASS_P12_BASE64`, `PASS_P12_PASSWORD` | Optional: Apple Wallet. Pass Type ID certificate and key from Keychain as .p12, base64 (`base64 -i pass.p12 \| pbcopy`) |

## Endpoints

| Path | What |
| --- | --- |
| `GET /` | Home page: iMessage button, web preview, live redacted mirror |
| `POST /webhooks/linq` | Linq webhook (signed) |
| `POST /api/brain` | Web preview, same bot as iMessage |
| `GET /api/turns` | Last 5 turns, redacted |
| `GET /api/health` | Health check (`?deep=1` also checks the Nebius key and model) |
| `GET /admin` | Owner's numbers (off unless `ADMIN_PASSWORD` is set) |
| `GET /terms`, `GET /privacy` | Terms and Privacy Policy |
| `GET /p/:id` | Card page (or *no longer available* once deleted) |
| `GET /p/:id/card.png` | Card picture sent in the chat |
| `GET /p/:id/qr.png` | QR code only |
| `GET /p/:id/contact.vcf` | Add to contacts |
| `GET /p/:id/card.pkpass` | Add to Apple Wallet (off unless the certificate is set) |

## Code map

| File | What |
| --- | --- |
| `src/server.js` | HTTP routes, hourly clean-up of old cards |
| `src/brain.js` | The conversation: steps, questions, replies, DELETE MY CARDS |
| `src/start.js` | The START word and the `sms:` link |
| `src/event.js` | Reads event pages safely and cleans what they say |
| `src/nebius.js` | Nebius calls and prompts |
| `src/profile.js` | Sorts the answer into fields, with a rule-based fallback |
| `src/fields.js` | Which links fit which event |
| `src/store.js` | SQLite: cards, unfinished chats, visit and card counts, expiry |
| `src/card.js` | Card page, vCard, *no longer available* page |
| `src/cardimage.js` | Card picture via headless Chromium |
| `src/wallet.js` | Signed Apple Wallet pass |
| `src/color.js`, `src/icons.js` | Card colours from the event; inline icons |
| `src/linq.js`, `src/inbox.js` | Linq webhook, sending, de-duplication |
| `src/turns.js` | The redacted live mirror |
| `src/limits.js` | Rate limits |
| `src/privacy.js` | Hashing, redaction, Merry Shipmas user reporting |
| `src/companion.js` | Home page |
| `src/admin.js` | Owner's numbers page |
| `src/legal.js` | Terms and Privacy Policy |
