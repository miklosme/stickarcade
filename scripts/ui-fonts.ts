// Procedural 2x smooth anti-aliased bitmap font builder for `font_highscore` and `font_bigscore`.
// Renders all printable ASCII glyphs (0x20..0x7e) at 4x oversampling via ImageMagick + FreeType
// (NotoSans-Bold) with rounded stroke softening, dark charcoal-brown back-rim, subtle lower-left
// 3D wooden extrusion, and warm cream sunlit bevelled faces matching the remade UI text
// (`ui-buttons-main`, `ui-banners`, `s_font_score`), then Lanczos-downsamples to 2x atlas resolution.
import { PNG } from 'pngjs';
import type { Assets } from '../src/game/types';

export interface FontStyleSpec {
  /** Font key in src/game/original.json */
  name: 'font_highscore' | 'font_bigscore';
  /** Baseline Y in game pixels from top of line (measured from Original atlas-2.png). */
  baseline: number;
  /** FreeType pointsize in game pixels. */
  fontSize: number;
  /** Slight rounded stroke on the face itself (in game px) to soften sharp corners. */
  faceRound: number;
  /** Dark charcoal-brown outline stroke width (in game px). */
  outline: number;
  /** Subtle lower-left 3D extrusion shadow offset (in game px). */
  shadowDx: number;
  shadowDy: number;
}

export const UI_FONT_SPECS: FontStyleSpec[] = [
  {
    name: 'font_highscore',
    baseline: 25,
    fontSize: 24.5,
    faceRound: 0.7,
    outline: 3.1,
    shadowDx: -0.55,
    shadowDy: 1.25,
  },
  {
    name: 'font_bigscore',
    baseline: 33,
    fontSize: 34.0,
    faceRound: 1.0,
    outline: 4.2,
    shadowDx: -0.75,
    shadowDy: 1.7,
  },
];

export interface FontGlyphItem {
  font: string;
  char: string;
  img: PNG;
  dw: number;
  dh: number;
  ox: number;
  oy: number;
  shift: number;
}

const FONT_CANDIDATES = [
  '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/freefont/FreeSansBold.ttf',
];

const OVERSAMPLE = 2; // render at 2x * SCALE = 4x game px, then Lanczos-downsample to SCALE (2x)
const COLS = 16;

async function resolveFontFile(): Promise<string> {
  for (const p of FONT_CANDIDATES) {
    if (await Bun.file(p).exists()) return p;
  }
  throw new Error(`No bold sans-serif TTF found (checked: ${FONT_CANDIDATES.join(', ')})`);
}

function annotateEscape(ch: string): string {
  if (ch === '%') return '%%';
  if (ch === '@') return '\\@';
  if (ch === '\\') return '\\\\';
  return ch;
}

function bleed(img: PNG, passes: number) {
  const { width, height, data } = img;
  const n = width * height;
  const filled = new Uint8Array(n);
  for (let i = 0; i < n; i++) filled[i] = data[i * 4 + 3]! > 0 ? 1 : 0;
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

async function runMagick(args: string[], outPath: string): Promise<PNG> {
  const proc = Bun.spawn(['magick', ...args, '-depth', '8', `png32:${outPath}`], {
    stdout: 'ignore',
    stderr: 'pipe',
  });
  const [code, err] = await Promise.all([proc.exited, new Response(proc.stderr).text()]);
  if (code !== 0) throw new Error(`magick failed (${code}): ${err}`);
  return PNG.sync.read(Buffer.from(await Bun.file(outPath).arrayBuffer()));
}

export async function renderUiFonts(
  orig: Assets,
  cacheDir: string,
  scale: number,
  margin: number,
): Promise<{
  items: FontGlyphItem[];
  spaces: Record<string, { height: number; spaceShift: number }>;
}> {
  const fontFile = await resolveFontFile();
  const items: FontGlyphItem[] = [];
  const spaces: Record<string, { height: number; spaceShift: number }> = {};
  const renderScale = scale * OVERSAMPLE; // 4x game px

  for (const spec of UI_FONT_SPECS) {
    const origFont = orig.fonts[spec.name];
    if (!origFont) throw new Error(`Missing original font ${spec.name}`);

    const visibleChars: string[] = [];
    for (let code = 33; code <= 126; code++) {
      const ch = String.fromCharCode(code);
      if (origFont.glyphs[ch]) visibleChars.push(ch);
    }
    spaces[spec.name] = {
      height: origFont.height,
      spaceShift: origFont.glyphs[' ']?.shift ?? Math.round(origFont.height * 0.25),
    };

    const yPad = 6; // game px padding above y=0 so ascender outlines never clip
    const cellW = Math.ceil(origFont.height * 1.6);
    const cellH = origFont.height + yPad * 2;
    const rows = Math.ceil(visibleChars.length / COLS);
    const sheetW = COLS * cellW * renderScale;
    const sheetH = rows * cellH * renderScale;
    const cellW4 = cellW * renderScale;
    const cellH4 = cellH * renderScale;

    const pt4 = (spec.fontSize * renderScale).toFixed(2);
    const round4 = (spec.faceRound * renderScale).toFixed(2);
    const outline4 = (spec.outline * renderScale).toFixed(2);
    const shadowOutline4 = (spec.outline * 1.12 * renderScale).toFixed(2);
    const sdx4 = spec.shadowDx * renderScale;
    const sdy4 = spec.shadowDy * renderScale;

    const fmtOff = (x: number, y: number) => `+${Math.round(x)}+${Math.round(y)}`;
    const xOffsetInCell = cellW * 0.25 * renderScale;

    // Pass 1: Back-rim + subtle lower-left 3D extrusion (dark charcoal-brown).
    const rimArgs: string[] = [
      '-size',
      `${sheetW}x${sheetH}`,
      'xc:none',
      '-font',
      fontFile,
      '-pointsize',
      pt4,
      '-fill',
      '#1d1816',
      '-stroke',
      '#1d1816',
      '-strokewidth',
      shadowOutline4,
    ];
    for (let idx = 0; idx < visibleChars.length; idx++) {
      const ch = annotateEscape(visibleChars[idx]!);
      const col = idx % COLS;
      const row = (idx / COLS) | 0;
      const gx = col * cellW4 + xOffsetInCell + sdx4;
      const by = (row * cellH + yPad + spec.baseline) * renderScale + sdy4;
      rimArgs.push('-annotate', fmtOff(gx, by), ch);
    }
    rimArgs.push('-fill', '#2a2420', '-stroke', '#2a2420', '-strokewidth', outline4);
    for (let idx = 0; idx < visibleChars.length; idx++) {
      const ch = annotateEscape(visibleChars[idx]!);
      const col = idx % COLS;
      const row = (idx / COLS) | 0;
      const gx = col * cellW4 + xOffsetInCell;
      const by = (row * cellH + yPad + spec.baseline) * renderScale;
      rimArgs.push('-annotate', fmtOff(gx, by), ch);
    }

    // Pass 2: Smooth rounded face mask (white) so we can shade a warm sunlit bevel gradient cleanly in JS.
    const faceArgs: string[] = [
      '-size',
      `${sheetW}x${sheetH}`,
      'xc:none',
      '-font',
      fontFile,
      '-pointsize',
      pt4,
      '-fill',
      '#ffffff',
      '-stroke',
      '#ffffff',
      '-strokewidth',
      round4,
    ];
    for (let idx = 0; idx < visibleChars.length; idx++) {
      const ch = annotateEscape(visibleChars[idx]!);
      const col = idx % COLS;
      const row = (idx / COLS) | 0;
      const gx = col * cellW4 + xOffsetInCell;
      const by = (row * cellH + yPad + spec.baseline) * renderScale;
      faceArgs.push('-annotate', fmtOff(gx, by), ch);
    }

    const [rimSheet, faceSheet] = await Promise.all([
      runMagick(rimArgs, `${cacheDir}/${spec.name}-rim.4x.png`),
      runMagick(faceArgs, `${cacheDir}/${spec.name}-face.4x.png`),
    ]);

    // Composite warm cream bevelled face (upper-right sunlit highlight + soft lower-left shade) over charcoal rim.
    const sheet4x = new PNG({ width: sheetW, height: sheetH });
    const bevelShift = Math.max(1, Math.round(renderScale * 0.45));
    const capTopRel = (yPad + spec.baseline - spec.fontSize * 0.72) * renderScale;
    const capBotRel = (yPad + spec.baseline + spec.fontSize * 0.1) * renderScale;

    for (let y = 0; y < sheetH; y++) {
      const localY = y % cellH4;
      const gradT = Math.max(0, Math.min(1, (localY - capTopRel) / (capBotRel - capTopRel)));
      // Warm cream-white neutral face (#fbf8f2 top -> #f2ebde mid -> #dcd3c4 bottom) so gold/white tints stay clean.
      const baseR = Math.round(251 - gradT * 31);
      const baseG = Math.round(248 - gradT * 37);
      const baseB = Math.round(242 - gradT * 46);

      for (let x = 0; x < sheetW; x++) {
        const i = (y * sheetW + x) * 4;
        const rimA = rimSheet.data[i + 3]! / 255;
        const faceA = faceSheet.data[i + 3]! / 255;
        if (rimA <= 0 && faceA <= 0) continue;

        let fr = baseR,
          fg = baseG,
          fb = baseB;
        if (faceA > 0) {
          // Subtle sunlit upper-right inner bevel rim and darker lower-left edge inside the letter face.
          const upRightX = Math.min(sheetW - 1, x + bevelShift);
          const upRightY = Math.max(0, y - bevelShift);
          const dnLeftX = Math.max(0, x - bevelShift);
          const dnLeftY = Math.min(sheetH - 1, y + bevelShift);
          const aUR = faceSheet.data[(upRightY * sheetW + upRightX) * 4 + 3]! / 255;
          const aDL = faceSheet.data[(dnLeftY * sheetW + dnLeftX) * 4 + 3]! / 255;
          const hi = Math.max(0, faceA - aUR);
          const lo = Math.max(0, faceA - aDL);
          fr = Math.min(255, Math.max(0, Math.round(fr + hi * 18 - lo * 22)));
          fg = Math.min(255, Math.max(0, Math.round(fg + hi * 16 - lo * 24)));
          fb = Math.min(255, Math.max(0, Math.round(fb + hi * 12 - lo * 26)));
        }

        // Standard Porter-Duff "face over rim" compositing.
        const outA = faceA + rimA * (1 - faceA);
        if (outA <= 0) continue;
        const rr = rimSheet.data[i]!;
        const rg = rimSheet.data[i + 1]!;
        const rb = rimSheet.data[i + 2]!;
        sheet4x.data[i] = Math.round((fr * faceA + rr * rimA * (1 - faceA)) / outA);
        sheet4x.data[i + 1] = Math.round((fg * faceA + rg * rimA * (1 - faceA)) / outA);
        sheet4x.data[i + 2] = Math.round((fb * faceA + rb * rimA * (1 - faceA)) / outA);
        sheet4x.data[i + 3] = Math.round(outA * 255);
      }
    }

    await Bun.write(`${cacheDir}/${spec.name}.4x.png`, PNG.sync.write(sheet4x));

    for (let idx = 0; idx < visibleChars.length; idx++) {
      const ch = visibleChars[idx]!;
      const origGlyph = origFont.glyphs[ch]!;
      const col = idx % COLS;
      const row = (idx / COLS) | 0;
      const rx0 = col * cellW4;
      const ry0 = row * cellH4;

      // Find tight painted bounds inside this cell (in 4x sheet coordinates).
      let x0 = cellW4,
        y0 = cellH4,
        x1 = -1,
        y1 = -1;
      for (let y = 0; y < cellH4; y++) {
        for (let x = 0; x < cellW4; x++) {
          const a = sheet4x.data[((ry0 + y) * sheet4x.width + (rx0 + x)) * 4 + 3]!;
          if (a > 4) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      if (x1 < x0 || y1 < y0) continue;

      const gw4 = x1 - x0 + 1;
      const gh4 = y1 - y0 + 1;
      const crop4 = new PNG({ width: gw4, height: gh4 });
      for (let y = 0; y < gh4; y++) {
        for (let x = 0; x < gw4; x++) {
          const si = ((ry0 + y0 + y) * sheet4x.width + (rx0 + x0 + x)) * 4;
          const di = (y * gw4 + x) * 4;
          crop4.data[di] = sheet4x.data[si]!;
          crop4.data[di + 1] = sheet4x.data[si + 1]!;
          crop4.data[di + 2] = sheet4x.data[si + 2]!;
          crop4.data[di + 3] = sheet4x.data[si + 3]!;
        }
      }
      bleed(crop4, 4);

      // Fit horizontally so wide glyphs never collide with neighbours while keeping natural aspect for most glyphs.
      const naturalW = gw4 / renderScale;
      const naturalH = gh4 / renderScale;
      const maxW = Math.max(origGlyph.shift + 1.6, origGlyph.w + 2.6);
      const squeezeX = naturalW > maxW ? Math.max(0.8, maxW / naturalW) : 1;
      const drawW = naturalW * squeezeX;
      const drawH = naturalH;

      const pxW = Math.max(1, Math.round(drawW * scale));
      const pxH = Math.max(1, Math.round(drawH * scale));
      const outW = pxW + margin * 2;
      const outH = pxH + margin * 2;

      const code = ch.charCodeAt(0);
      const inPng = `${cacheDir}/${spec.name}-${code}.in.png`;
      const outPng = `${cacheDir}/${spec.name}-${code}.out.png`;
      await Bun.write(inPng, PNG.sync.write(crop4));
      await Bun.$`magick ${inPng} -filter Lanczos -resize ${pxW}x${pxH}! -background none -gravity center -extent ${outW}x${outH} ${outPng}`.quiet();
      const resized = PNG.sync.read(Buffer.from(await Bun.file(outPng).arrayBuffer()));
      bleed(resized, 4);

      const scaleX = pxW / drawW;
      const scaleY = pxH / drawH;
      const dw = outW / scaleX;
      const dh = outH / scaleY;

      // Center horizontally within Original advance `shift` (preserving tabular digits and balanced kerning),
      // and align vertically to exact baseline from `y = 0`.
      const placeX = (origGlyph.shift - drawW) / 2;
      const placeY = y0 / renderScale - yPad;
      const ox = -(placeX - margin / scaleX);
      const oy = -(placeY - margin / scaleY);

      items.push({
        font: spec.name,
        char: ch,
        img: resized,
        dw: Number(dw.toFixed(3)),
        dh: Number(dh.toFixed(3)),
        ox: Number(ox.toFixed(3)),
        oy: Number(oy.toFixed(3)),
        shift: origGlyph.shift,
      });
    }
  }

  return { items, spaces };
}
