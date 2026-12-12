import type { PNG } from 'pngjs';

// Shared by the UI, Art and Stage. Normal maps keep their own encoding.
export const WEBP_FLAGS = ['-quality', '85', '-define', 'webp:alpha-quality=90', '-define', 'webp:method=6'];

/**
 * Fill RGB under pixels with alpha <= `threshold` from the nearest pixels with alpha > `threshold`,
 * `passes` pixels outward. Prevents green/dark fringes during downscaling, bilinear filtering, and mipmapping.
 */
export function bleed(img: PNG, passes = 3, threshold = 0, clearBelow = true) {
  const { width, height, data } = img;
  const n = width * height;
  const filled = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (data[i * 4 + 3]! > threshold) {
      filled[i] = 1;
    } else if (clearBelow) {
      data[i * 4] = 0;
      data[i * 4 + 1] = 0;
      data[i * 4 + 2] = 0;
    }
  }
  for (let pass = 0; pass < passes; pass++) {
    const next = new Uint8Array(n);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (filled[i]) continue;
        let r = 0,
          g = 0,
          b = 0,
          count = 0;
        for (const [ox, oy] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ] as const) {
          const xx = x + ox,
            yy = y + oy;
          if (xx < 0 || yy < 0 || xx >= width || yy >= height || !filled[yy * width + xx]) continue;
          const j = (yy * width + xx) * 4;
          r += data[j]!;
          g += data[j + 1]!;
          b += data[j + 2]!;
          count++;
        }
        if (!count) continue;
        next[i] = 1;
        const j = i * 4;
        data[j] = Math.round(r / count);
        data[j + 1] = Math.round(g / count);
        data[j + 2] = Math.round(b / count);
      }
    }
    for (let i = 0; i < n; i++) if (next[i]) filled[i] = 1;
  }
}
