// Card colours.
// Rule: only the event's own hue (and neighbours within a few degrees) is used,
// so colours never clash. The vibe changes saturation, lightness and speed.

export const VIBES = {
  business: { sat: 0.55, bg: 13, blobL: [42, 30, 50, 36], spread: 10, speed: 20 },
  tech: { sat: 0.8, bg: 10, blobL: [45, 28, 55, 38], spread: 14, speed: 15 },
  creative: { sat: 1, bg: 16, blobL: [52, 40, 58, 46], spread: 20, speed: 12 },
  fun: { sat: 1, bg: 20, blobL: [56, 44, 60, 50], spread: 18, speed: 8 },
};

// Used when the event page has no usable brand colour.
const BASE = {
  business: { h: 212, s: 70 },
  tech: { h: 165, s: 70 },
  creative: { h: 330, s: 70 },
  fun: { h: 22, s: 80 },
};

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

// Accepts #rgb, #rrggbb and rgb(r, g, b). Returns {h, s, l} or null.
export function parseCssColor(value) {
  const v = String(value ?? '').trim().toLowerCase();
  let m = v.match(/^#([0-9a-f]{3})$/);
  if (m) {
    const [r, g, b] = m[1].split('').map((c) => parseInt(c + c, 16));
    return rgbToHsl(r, g, b);
  }
  m = v.match(/^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/);
  if (m) {
    const n = parseInt(m[1], 16);
    return rgbToHsl((n >> 16) & 255, (n >> 8) & 255, n & 255);
  }
  m = v.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/);
  if (m) return rgbToHsl(+m[1], +m[2], +m[3]);
  return null;
}

// Greys, near-black and near-white say nothing about the event: skip them.
export function usableBrandColor(hsl) {
  return Boolean(hsl && hsl.s >= 20 && hsl.l >= 12 && hsl.l <= 92);
}

const css = (h, s, l) =>
  `hsl(${(((Math.round(h) % 360) + 360) % 360)} ${Math.round(Math.min(100, Math.max(0, s)))}% ${Math.round(l)}%)`;

export function palette(theme, brand) {
  const vibe = VIBES[theme] ?? VIBES.business;
  const base = usableBrandColor(brand) ? brand : BASE[theme] ?? BASE.business;
  const s = Math.max(base.s, 60) * vibe.sat;
  const hues = [base.h, base.h - vibe.spread, base.h + vibe.spread, base.h + vibe.spread / 2];
  return {
    bg: css(base.h, s, vibe.bg),
    blobs: hues.map((h, i) => css(h, s, vibe.blobL[i])),
    durations: [1, 1.2, 1.4, 1.6].map((k) => Math.round(vibe.speed * k)),
    fromEvent: usableBrandColor(brand),
  };
}
