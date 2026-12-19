// Inline SVG icons from @tabler/icons (MIT), so the card needs no CDN.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const dir = join(dirname(require.resolve('@tabler/icons/package.json')), 'icons', 'outline');

const NAMES = [
  'brand-linkedin',
  'brand-x',
  'brand-instagram',
  'brand-github',
  'world',
  'tag',
  'address-book',
  'arrow-up-right',
];

const cache = Object.fromEntries(
  NAMES.map((n) => [
    n,
    readFileSync(join(dir, `${n}.svg`), 'utf8')
      .replace(/\s+/g, ' ')
      .replace(/width="24"/, 'width="1em"')
      .replace(/height="24"/, 'height="1em"')
      .replace(/class="[^"]*"/, 'class="ic" aria-hidden="true" focusable="false"')
      .trim(),
  ]),
);

export const icon = (name) => cache[name] ?? '';

// The same icon as an <img> source for the card image, drawn in `color`.
export function iconDataUri(name, color = '#ffffff', size = 48) {
  const svg = (cache[name] ?? '')
    .replace(/width="1em"/, `width="${size}"`)
    .replace(/height="1em"/, `height="${size}"`)
    .replace(/ class="[^"]*"| aria-hidden="true"| focusable="false"/g, '')
    .replace(/currentColor/g, color);
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}
