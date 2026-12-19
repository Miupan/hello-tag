// The front of the card as a PNG, sent in the chat instead of a bare QR code
// and used as the link preview image. Drawn with satori (layout to SVG) and
// resvg (SVG to PNG), so no browser is needed on the server.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import QRCode from 'qrcode';
import { palette } from './color.js';
import { iconDataUri } from './icons.js';

const require = createRequire(import.meta.url);
const fontDir = (pkg) => dirname(require.resolve(`${pkg}/package.json`));

export const IMAGE_WIDTH = 800;
export const IMAGE_HEIGHT = 1400;
const PAD = 48;

const LABEL = { linkedin: 'LinkedIn', x: 'X', instagram: 'Instagram', github: 'GitHub', website: 'Website' };
const ICON = { linkedin: 'brand-linkedin', x: 'brand-x', instagram: 'brand-instagram', github: 'brand-github', website: 'world' };
const VERB = {
  linkedin: 'Connect on LinkedIn',
  x: 'Follow on X',
  instagram: 'Follow on Instagram',
  github: 'Follow on GitHub',
  website: 'Visit website',
};

// Latin text uses Inter. Names in Japanese (or other scripts Noto Sans JP
// covers) pull in only the font slices that contain their characters.
const inter = (w) => readFileSync(join(fontDir('@fontsource/inter'), 'files', `inter-latin-${w}-normal.woff`));
const BASE_FONTS = [
  { name: 'Inter', data: inter(400), weight: 400, style: 'normal' },
  { name: 'Inter', data: inter(600), weight: 600, style: 'normal' },
  { name: 'Inter', data: inter(700), weight: 700, style: 'normal' },
];

const jpDir = fontDir('@fontsource/noto-sans-jp');
const jpSlices = (weight) => {
  const css = readFileSync(join(jpDir, `${weight}.css`), 'utf8');
  return [...css.matchAll(/files\/([\w-]+\.woff)\)[^;]*;\s*unicode-range:\s*([^;]+);/g)].map(([, file, ranges]) => ({
    file,
    ranges: ranges.split(',').map((r) => {
      const [a, b] = r.trim().replace(/^U\+/i, '').split('-');
      return [parseInt(a, 16), parseInt(b ?? a, 16)];
    }),
  }));
};
const JP = { 400: jpSlices(400), 700: jpSlices(700) };
const sliceCache = new Map();

function fontsFor(text) {
  const extra = [...new Set([...text].map((c) => c.codePointAt(0)).filter((cp) => cp > 0x24f))];
  if (!extra.length) return BASE_FONTS;
  const out = [...BASE_FONTS];
  for (const weight of [400, 700]) {
    for (const slice of JP[weight]) {
      if (!extra.some((cp) => slice.ranges.some(([a, b]) => cp >= a && cp <= b))) continue;
      if (!sliceCache.has(slice.file)) sliceCache.set(slice.file, readFileSync(join(jpDir, 'files', slice.file)));
      out.push({ name: `Noto Sans JP ${slice.file}`, data: sliceCache.get(slice.file), weight, style: 'normal' });
    }
  }
  return out;
}

// palette() gives "hsl(h s% l%)"; turn it into hex for the renderer.
function hex(color) {
  const m = String(color).match(/hsl\(\s*([\d.-]+)\s+([\d.]+)%\s+([\d.]+)%\s*\)/);
  if (!m) return color;
  const h = ((Number(m[1]) % 360) + 360) % 360;
  const s = Number(m[2]) / 100;
  const l = Number(m[3]) / 100;
  const f = (n) => {
    const k = (n + h / 30) % 12;
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

// Tiny element helper: satori takes React-like objects.
const h = (type, style, ...children) => ({
  type,
  props: { style, children: children.flat().filter((c) => c !== null && c !== false && c !== undefined) },
});
const img = (src, size, style = {}) => ({ type: 'img', props: { src, width: size, height: size, style } });
const label = (text, style = {}) =>
  h('div', { fontSize: 22, letterSpacing: 1.8, opacity: 0.65, ...style }, text);

export async function renderCardImage(card, publicUrl) {
  const ev = card.event;
  const p = card.profile;
  const pal = palette(ev.theme, ev.brand);
  const cardUrl = `${publicUrl}/p/${card.id}`;
  const qr = await QRCode.toString(cardUrl, { type: 'svg', margin: 0, color: { dark: '#111111', light: '#ffffff' } });
  const qrSrc = `data:image/svg+xml;base64,${Buffer.from(qr).toString('base64')}`;
  const main = p.links[0];
  const rest = p.links.slice(1);
  const showRole = ev.kind && ev.kind !== 'social' && p.role;
  const nameSize = p.name.length > 16 ? 72 : 88;

  // Soft colour blobs, like the live card's blurred background.
  const blob = (color, style) =>
    h('div', {
      position: 'absolute',
      borderRadius: 9999,
      backgroundImage: `radial-gradient(circle at center, ${hex(color)} 0%, ${hex(color)}00 68%)`,
      ...style,
    });

  const content = h(
    'div',
    {
      position: 'absolute',
      left: PAD,
      top: PAD,
      width: IMAGE_WIDTH - PAD * 2,
      height: IMAGE_HEIGHT - PAD * 2,
      display: 'flex',
      flexDirection: 'column',
    },
    h(
      'div',
      { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' },
      h(
        'div',
        { display: 'flex', alignItems: 'center', fontSize: 30, fontWeight: 600 },
        img(iconDataUri('tag'), 34, { marginRight: 12 }),
        'Hello Tag',
      ),
      h(
        'div',
        { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', width: 420, flexShrink: 0 },
        label('EVENT'),
        h('div', { fontSize: 30, marginTop: 4, textAlign: 'right' }, ev.eventName),
      ),
    ),

    h(
      'div',
      { display: 'flex', flexDirection: 'column', marginTop: 60 },
      showRole ? label(p.role, { fontSize: 28, letterSpacing: 0.3, opacity: 0.8 }) : label("HELLO, I'M"),
      h('div', { fontSize: nameSize, fontWeight: 700, lineHeight: 1.04, marginTop: 8, letterSpacing: -0.5 }, p.name),
    ),

    p.current
      ? h(
          'div',
          { display: 'flex', flexDirection: 'column', marginTop: 36 },
          label('WORKING ON'),
          h('div', { fontSize: 30, marginTop: 6, lineHeight: 1.3 }, p.current),
        )
      : null,

    main ? h('div', { height: 1, backgroundColor: 'rgba(255,255,255,0.3)', marginTop: 36 }) : null,
    main
      ? h(
          'div',
          { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 28 },
          h(
            'div',
            { display: 'flex', alignItems: 'center', fontSize: 30, fontWeight: 600 },
            img(iconDataUri(ICON[main.type]), 40, { marginRight: 18 }),
            VERB[main.type],
          ),
          img(iconDataUri('arrow-up-right'), 40),
        )
      : null,
    rest.length
      ? h(
          'div',
          { display: 'flex', marginTop: 26 },
          rest.map((l) => img(iconDataUri(ICON[l.type]), 40, { marginRight: 30 })),
        )
      : null,

    h(
      'div',
      { display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: 'auto' },
      h('div', { display: 'flex', backgroundColor: '#ffffff', padding: 28 }, img(qrSrc, 260)),
      h('div', { fontSize: 24, opacity: 0.75, marginTop: 14 }, 'Scan to connect'),
    ),
  );

  const tree = h(
    'div',
    {
      width: IMAGE_WIDTH,
      height: IMAGE_HEIGHT,
      display: 'flex',
      position: 'relative',
      overflow: 'hidden',
      backgroundColor: hex(pal.bg),
      color: '#ffffff',
      fontFamily: 'Inter',
    },
    blob(pal.blobs[0], { width: 560, height: 560, left: -120, top: -20, opacity: 0.85 }),
    blob(pal.blobs[1], { width: 640, height: 640, left: 340, top: 760, opacity: 0.8 }),
    blob(pal.blobs[2], { width: 460, height: 460, left: 180, top: 520, opacity: 0.7 }),
    blob(pal.blobs[3], { width: 500, height: 500, left: 440, top: 180, opacity: 0.75 }),
    content,
  );

  const text = [ev.eventName, p.role, p.name, p.current].filter(Boolean).join('');
  const svg = await satori(tree, { width: IMAGE_WIDTH, height: IMAGE_HEIGHT, fonts: fontsFor(text) });
  return new Resvg(svg, { fitTo: { mode: 'width', value: IMAGE_WIDTH } }).render().asPng();
}

// Cards never change, so keep recent images in memory.
const cache = new Map();
export async function cardImage(card, publicUrl) {
  const key = `${card.id}|${publicUrl}`;
  if (cache.has(key)) return cache.get(key);
  const png = await renderCardImage(card, publicUrl);
  cache.set(key, png);
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return png;
}

export { LABEL };
