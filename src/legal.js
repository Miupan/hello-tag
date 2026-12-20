// Terms of use and privacy policy, at /terms and /privacy.
// Plain words, and only what the code really does.

const UPDATED = '20 December 2026';
const ISSUES = 'https://github.com/Miupan/hello-tag/issues';

function page(title, body) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Hello Tag</title>
<meta name="description" content="${title} for Hello Tag, a profile card for every event, by text.">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #07120f; color: #f5f5f7; line-height: 1.6;
         font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif; }
  main { max-width: 680px; margin: 0 auto; padding: 28px 22px 56px; }
  .top { display: flex; justify-content: space-between; align-items: center; font-size: 14px; margin-bottom: 28px; }
  .top a { color: inherit; text-decoration: none; font-weight: 600; }
  .top nav a { font-weight: 400; opacity: .7; margin-left: 14px; }
  .top nav a[aria-current] { opacity: 1; text-decoration: underline; text-underline-offset: 4px; }
  h1 { font-size: 30px; line-height: 1.2; margin: 0 0 6px; }
  .sub { font-size: 13px; opacity: .6; margin: 0 0 22px; }
  .lead { font-size: 16px; opacity: .85; }
  h2 { font-size: 17px; margin: 30px 0 6px; }
  p, li { font-size: 15px; opacity: .85; }
  ul { padding-left: 20px; margin: 6px 0; }
  li { margin: 4px 0; }
  a { color: #7fe0bd; }
  code { font: 14px ui-monospace, SFMono-Regular, monospace; background: rgba(255,255,255,.08); padding: 1px 6px; }
  footer { margin-top: 44px; padding-top: 16px; border-top: 1px solid rgba(255,255,255,.14); font-size: 12px; opacity: .55; }
</style>
</head>
<body>
<main>
  <div class="top"><a href="/">Hello Tag</a>
    <nav><a href="/terms"${title === 'Terms of use' ? ' aria-current="page"' : ''}>Terms</a><a href="/privacy"${title === 'Privacy policy' ? ' aria-current="page"' : ''}>Privacy</a></nav></div>
  <h1>${title}</h1>
  <p class="sub">Last updated ${UPDATED}</p>
  ${body}
  <footer>Hello Tag is a hackathon project built for Merry Shipmas 2026. Questions: <a href="${ISSUES}">GitHub issues</a>.</footer>
</main>
</body>
</html>`;
}

export function renderPrivacy() {
  return page(
    'Privacy policy',
    `<p class="lead">Hello Tag makes a profile card for an event from a few text messages. This page says what we keep,
  who else sees it, and how to delete it. In short: your phone number is never stored, and your card is public
  to anyone who has its link.</p>

  <h2>What you send us</h2>
  <ul>
    <li>Your messages: the event link, and your answer (name, role, what you're working on, links).</li>
    <li>On iMessage, your phone number. It comes with each message from Linq, the service that runs our iMessage number.</li>
    <li>On the web preview, a random ID that your browser keeps in local storage.</li>
    <li>When you open our home page, the Merry Shipmas hackathon's visit counter keeps its own random ID in your browser
      and sends it to Merry Shipmas to count visits. We set no cookies of our own and show no ads.</li>
  </ul>

  <h2>How we use it</h2>
  <ul>
    <li><b>Phone number.</b> Turned into a scrambled code (a keyed hash) the moment it arrives. The code keeps your chat
      together, limits how fast messages can be sent, counts users and lets you delete your cards. Your number is
      only used to send our replies back through Linq. It is not saved.</li>
    <li><b>Event link.</b> Our server opens the page to read the event's name and kind. It does not log in or run scripts.</li>
    <li><b>Your answer and the event page text.</b> Sent to Nebius Token Factory, which runs an open AI model
      (gpt-oss-120b) to sort your answer into card fields and to read the event.</li>
    <li><b>Your card.</b> Your name, role, what you're working on, your links and the event name are saved and shown at
      the card's link, as a page and as a picture. Anyone with the link can see it. We don't list cards anywhere, and we
      ask search engines not to index them.</li>
    <li><b>Live demo on our home page.</b> The last 5 conversations are shown there so people without an iPhone can see
      Hello Tag working. Your answer is never quoted: it shows only as a note like "[profile answer: name, role, 2 links]".
      Only keywords such as START, the event page address and the event's name are shown as sent. Email addresses, phone
      numbers, profile links, handles and card links are removed. Kept in memory only, gone when the server restarts.</li>
    <li><b>Counting users.</b> We save the scrambled code, the day and the channel (iMessage or web), so we can see how
      many people use Hello Tag. We may share that scrambled code, never your number or messages, with the Merry
      Shipmas hackathon to count users.</li>
    <li><b>Server logs.</b> Our host keeps short technical logs, such as errors and the IP address of requests.
      IP addresses are also held in memory for a minute to stop abuse.</li>
  </ul>

  <h2>Who else handles it</h2>
  <ul>
    <li><b>Linq</b>: sends and receives the iMessages.</li>
    <li><b>Nebius</b>: runs the AI model that reads your answer and the event page.</li>
    <li><b>Railway</b>: hosts the server and the database.</li>
  </ul>
  <p>Each of them handles data under its own terms. We don't sell your data or use it for ads.</p>

  <h2>How long we keep it</h2>
  <ul>
    <li>Cards: deleted automatically 7 days after they're made, or right away if you delete them first.
      A pass you added to Apple Wallet stays on your phone, but it shows as expired on that day.</li>
    <li>An unfinished chat: the event and what you've answered so far, until you finish it, or for up to 2 hours.</li>
    <li>User counts: the scrambled code and the day, for as long as the project runs.</li>
  </ul>

  <h2>Delete your cards</h2>
  <p>Text <code>DELETE MY CARDS</code> to Hello Tag from the same phone, or type it in the web preview in the same
  browser. Every card you made there is deleted right away, and its link stops working.</p>
  <p>Cards made on or before 20 December 2026 may not be found this way. They are still deleted automatically
  7 days after they were made. If you want yours gone sooner, open a <a href="${ISSUES}">GitHub issue</a> with the
  name and event on the card (not the link), and we'll remove it.</p>

  <h2>Children</h2>
  <p>Hello Tag is not meant for children under 13.</p>

  <h2>Changes</h2>
  <p>If this policy changes, we update this page and the date at the top.</p>`,
  );
}

export function renderTerms() {
  return page(
    'Terms of use',
    `<p class="lead">By using Hello Tag, by text or on the web, you agree to these terms. See also our
  <a href="/privacy">privacy policy</a>.</p>

  <h2>What Hello Tag is</h2>
  <p>A free project built for the Merry Shipmas 2026 hackathon. It may change, slow down or stop at any time,
  and cards may be removed when it ends.</p>

  <h2>Your card is public by link</h2>
  <p>Anyone who has your card's link can see it and save its contact details. Only put on it what you're happy to share.
  Cards are deleted 7 days after they're made; after that the link stops working.</p>

  <h2>What you may send</h2>
  <ul>
    <li>Only your own details, or details you have the right to share.</li>
    <li>No cards for someone else without their OK, and no pretending to be someone else.</li>
    <li>Nothing illegal, hateful, harassing or sexual, and no harmful links.</li>
  </ul>
  <p>We may remove any card that breaks these rules.</p>

  <h2>AI can make mistakes</h2>
  <p>An AI model sorts your answer into the card. Check your card. If something is wrong, make a new one and
  delete the old one by texting <code>DELETE MY CARDS</code>.</p>

  <h2>Fair use</h2>
  <p>Don't overload, attack, scrape or try to break the service. Messages are rate-limited, and the AI has an hourly cap.
  Your normal phone or iMessage terms and charges apply.</p>

  <h2>No warranty</h2>
  <p>Hello Tag is provided as it is, without any promise that it works or is available. To the extent the law allows,
  we are not liable for any loss from using it.</p>

  <h2>Contact</h2>
  <p>Questions or problems: open a <a href="${ISSUES}">GitHub issue</a>.</p>`,
  );
}
