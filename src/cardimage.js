// The front of the card exactly as the card page shows it, as a PNG: a
// headless Chromium opens the page at an iPhone's size and photographs it.
// Sent in the chat instead of a bare QR code and used as the link preview.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright-core';
import { renderCardPage } from './card.js';

const require = createRequire(import.meta.url);

// The page asks for Apple's system font, which a Linux server does not have.
// Inter (Latin) and Noto Sans JP (Japanese) are the closest open fonts; they
// are served to the page from node_modules, so the server needs none installed.
const FONT_HOST = 'https://fonts.hello-tag.local';
const fontPkgs = { inter: '@fontsource/inter', 'noto-sans-jp': '@fontsource/noto-sans-jp' };
const pkgDir = (name) => dirname(require.resolve(`${fontPkgs[name]}/package.json`));
const fontCss = Object.keys(fontPkgs)
  .flatMap((name) =>
    [400, 600, 700].map((w) =>
      readFileSync(join(pkgDir(name), `${w}.css`), 'utf8').replaceAll('url(./files/', `url(${FONT_HOST}/${name}/`),
    ),
  )
  .join('\n');
const FONT_STYLE = `${fontCss}
body, button { font-family: Inter, "Noto Sans JP", sans-serif !important; }`;

// iPhone 15 size. The card page fits itself to the screen, so this decides
// the card's shape and type sizes, as on a real phone.
const VIEWPORT = { width: 393, height: 852 };
const SCALE = 2;

let browser = null;
let idleTimer = null;
let running = 0;
const waiting = [];

async function getBrowser() {
  if (!browser || !browser.isConnected()) {
    browser = await chromium.launch({
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
    });
  }
  return browser;
}

// Chromium takes ~150 MB, so close it after a quiet minute.
function scheduleClose() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (running === 0 && browser) browser.close().catch(() => {});
    browser = null;
  }, 60_000);
  idleTimer.unref?.();
}

// At most two pages at once, so a burst of finished cards can't exhaust memory.
async function slot(fn) {
  if (running >= 2) await new Promise((r) => waiting.push(r));
  running++;
  clearTimeout(idleTimer);
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
    if (running === 0) scheduleClose();
  }
}

export async function renderCardImage(html) {
  return slot(async () => {
    const context = await (await getBrowser()).newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: SCALE,
      reducedMotion: 'reduce', // the still frame: no entrance animation, colours at rest
      javaScriptEnabled: false,
    });
    try {
      const page = await context.newPage();
      // Only our fonts may load; the page itself has everything inline.
      await page.route('**/*', (route) => {
        const url = route.request().url();
        if (!url.startsWith(FONT_HOST)) return route.abort();
        const [, name, file] = url.slice(FONT_HOST.length).split('/');
        if (!fontPkgs[name] || !/^[\w-]+\.woff2?$/.test(file ?? '')) return route.abort();
        return route.fulfill({ body: readFileSync(join(pkgDir(name), 'files', file)), contentType: 'font/woff2' });
      });
      await page.setContent(html.replace('</head>', `<style>${FONT_STYLE}</style></head>`), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(150);
      return await page.locator('.face.f').screenshot({ type: 'png', animations: 'disabled' });
    } finally {
      await context.close();
    }
  });
}

// Cards rarely change, so keep recent images in memory.
const cache = new Map();
const pending = new Map();
export async function cardImage(card, publicUrl) {
  if (cache.has(card.id)) return cache.get(card.id);
  if (pending.has(card.id)) return pending.get(card.id);
  const job = (async () => renderCardImage(await renderCardPage(card, publicUrl)))();
  pending.set(card.id, job);
  try {
    const png = await job;
    cache.set(card.id, png);
    if (cache.size > 200) cache.delete(cache.keys().next().value);
    return png;
  } finally {
    pending.delete(card.id);
  }
}

// The card changed (links added): take a new picture next time.
export function forgetCardImage(id) {
  cache.delete(id);
}

// Start the photo as soon as a card exists, so it is ready when Linq fetches it.
export function warmCardImage(card, publicUrl) {
  cardImage(card, publicUrl).catch((err) => console.error('[card image]', err.message));
}
