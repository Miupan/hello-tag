# Hello Tag

Text an event link. Get a name tag with a QR code, right in iMessage. No app, no login.

1. Text `START` to the Hello Tag number.
2. Send the link to the event you're going to.
3. Hello Tag reads the event, works out its vibe and asks for the links that fit it
   (LinkedIn for a business mixer, GitHub for a hackathon, Instagram for an art fair).
4. Answer in one message. You get a Wallet-style card and a QR code. People scan it and connect.

## How it works

- **iMessage** via [Linq](https://docs.linqapp.com/channel/imessage/llms.txt): signed webhook in
  (`POST /webhooks/linq`), replies out with text, the QR image and the card link.
- **Open models** via [Nebius Token Factory](https://api.tokenfactory.nebius.com/v1), two calls per card:
  1. read the event page: name, date, vibe, theme, which links to ask for;
  2. sort the person's free-form answer into fields (and drop networks they don't want shown).

  Every card shows the live model name, latency and tokens/sec from those calls (`src/nebius.js`).
- **Card colours** come from the event page's own `theme-color`. Only that hue is used; the vibe changes
  saturation, brightness and motion speed, so colours never clash.
- **Privacy**: phone numbers are HMAC-hashed before anything else sees them. The public mirror
  (`GET /api/turns`) redacts numbers and emails.

## Run locally

```bash
cp .env.example .env   # fill in keys
npm install
npm start              # http://localhost:3000
npm test               # fictional data only
```

## Deploy (Railway)

1. New project from this GitHub repo.
2. Add a volume mounted at `/data` and set `DATA_DIR=/data`.
3. Set the variables from `.env.example`. `PUBLIC_URL` is the Railway domain (https).
4. After the first deploy: `npm run linq:subscribe` (stores the webhook signing secret in `.env`;
   copy it to Railway's `LINQ_WEBHOOK_SECRET`).

## Endpoints

| Path | What |
| --- | --- |
| `GET /` | Companion page: one-tap iMessage button, web tester, live redacted mirror |
| `GET /api/health` | Health check |
| `POST /api/brain` | Web tester, same brain as iMessage |
| `GET /api/turns` | Last 5 turns, redacted |
| `GET /p/:id` | Card page |
| `GET /p/:id/qr.png` | QR image |
| `GET /p/:id/contact.vcf` | Add to contacts |
