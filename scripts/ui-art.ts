// Generate the source-art sheets for the remade 2D UI sprites (concept-art/prompts/jobs-ui.ts)
// through the Vercel `ai` CLI and save lossless WebP copies + prompts to concept-art/renders/08-ui/.
//
//   bun run ui:art [name ...] [--force]
//
// Needs the Vercel `ai` CLI on PATH, AI_GATEWAY_API_KEY (via .env or --env-file), and ImageMagick.
import { PNG } from 'pngjs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import original from '../src/game/original.json';
import type { Assets } from '../src/game/types';
import { CARD_H, CARD_W, KEY_RGB, jobs, type CardSlot, type UiJob } from '../concept-art/prompts/jobs-ui';

const MODEL = 'google/gemini-nano-banana-2.1';
const LOGO_REF = 'concept-art/renders/07-logo/logo-graffiti-wood';

const root = resolve(import.meta.dir, '..');
const outDir = `${root}/concept-art/renders/08-ui`;
const cache = `${root}/.cache/ui`;
const orig = original as Assets;

const args = process.argv.slice(2);
const force = args.includes('--force');
const filters = args.filter((a) => !a.startsWith('--'));

await mkdir(outDir, { recursive: true });
await mkdir(cache, { recursive: true });

// 2K 16:9 output (~2752x1536), matching scripts/stage-art.ts.
const optionsPath = `${cache}/provider-options.json`;
await Bun.write(optionsPath, JSON.stringify({ google: { imageConfig: { imageSize: '2K' } } }));

const atlasPages = await Promise.all(
  orig.pages.map(async (p) => PNG.sync.read(Buffer.from(await Bun.file(`${root}/public/${p}`).bytes()))),
);

/** Render a procedural layout-card guide (for custom or replaced UI pieces: icon tiles, keycaps, banners, scoreboard, prompts) as an RGBA PNG. */
async function renderCardGuide(
  guide: NonNullable<CardSlot['cardGuide']>,
  width: number,
  height: number,
): Promise<PNG> {
  let svg: string;
  if (guide === 'scoreboard-panel') {
    // 816x356 proportional wooden scoreboard frame with top-center red "SCOREBOARD" crest and two 5-row dark panels.
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 816 356">
      <rect x="6" y="24" width="804" height="326" rx="22" fill="#7d4a26" stroke="#452412" stroke-width="6"/>
      <rect x="28" y="64" width="366" height="264" rx="12" fill="#252322" stroke="#452412" stroke-width="4"/>
      <rect x="422" y="64" width="366" height="264" rx="12" fill="#252322" stroke="#452412" stroke-width="4"/>
      <rect x="268" y="4" width="280" height="52" rx="14" fill="#b4221c" stroke="#f3ebd8" stroke-width="4"/>
      <text x="408" y="39" text-anchor="middle" font-family="Ubuntu, DejaVu Sans, sans-serif" font-weight="700" font-size="30" letter-spacing="2" fill="#f3ebd8">SCOREBOARD</text>
    </svg>`;
  } else if (guide === 'scoreboard-badge') {
    // 288x56 proportional wooden score badge plaque.
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 288 56">
      <rect x="3" y="3" width="282" height="50" rx="14" fill="#7d4a26" stroke="#452412" stroke-width="4"/>
      <rect x="13" y="10" width="262" height="36" rx="9" fill="#252322"/>
    </svg>`;
  } else if (guide === 'prompt-panel') {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 540 290">
      <rect x="6" y="6" width="528" height="278" rx="22" fill="#4b3424" stroke="#7d5c3e" stroke-width="10"/>
      <line x1="20" y1="98" x2="520" y2="98" stroke="#362418" stroke-width="4"/>
      <line x1="20" y1="192" x2="520" y2="192" stroke="#362418" stroke-width="4"/>
    </svg>`;
  } else if (guide === 'btn-leave' || guide === 'btn-ok' || guide === 'btn-cancel') {
    const isRed = guide !== 'btn-cancel';
    const label = guide === 'btn-leave' ? 'LEAVE' : guide === 'btn-ok' ? 'OK' : 'CANCEL';
    const bg = isRed ? '#a8221e' : '#322d29';
    const stroke = isRed ? '#f0e4cc' : '#6c5e4e';
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 194 84">
      <rect x="4" y="4" width="186" height="76" rx="12" fill="${bg}" stroke="${stroke}" stroke-width="6"/>
      <text x="97" y="55" text-anchor="middle" font-family="Ubuntu, sans-serif" font-weight="bold" font-size="38" fill="#f3ebd8">${label}</text>
    </svg>`;
  } else if (guide === 'text-leave-title') {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 680 112">
      <text x="340" y="84" text-anchor="middle" font-family="Ubuntu, sans-serif" font-weight="bold" font-size="84" letter-spacing="4" fill="#c4221d" stroke="#f3ebd8" stroke-width="6">LEAVE GAME?</text>
    </svg>`;
  } else if (guide === 'text-leave-body') {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 880 148">
      <text x="440" y="60" text-anchor="middle" font-family="Ubuntu, sans-serif" font-weight="bold" font-size="52" letter-spacing="3" fill="#f3ebd8" stroke="#282320" stroke-width="5">ARE YOU SURE?</text>
      <text x="440" y="128" text-anchor="middle" font-family="Ubuntu, sans-serif" font-weight="bold" font-size="48" letter-spacing="2" fill="#f3ebd8" stroke="#282320" stroke-width="5">YOUR PROGRESS WILL BE LOST.</text>
    </svg>`;
  } else if (guide === 'text-your-name') {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 680 112">
      <text x="340" y="84" text-anchor="middle" font-family="Ubuntu, sans-serif" font-weight="bold" font-size="76" letter-spacing="4" fill="#f3ebd8" stroke="#282320" stroke-width="6">YOUR NAME IS:</text>
    </svg>`;
  } else if (guide === 'stick-base') {
    // 160x52 proportional horizontal thumbstick track, with an arrowhead at each end.
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 320 104">
      <rect x="4" y="4" width="312" height="96" rx="48" fill="#282625" stroke="#b8986c" stroke-width="6"/>
      <rect x="70" y="40" width="180" height="24" rx="12" fill="#1b1918"/>
      <polygon points="22,52 54,28 54,76" fill="#f3ebd8"/>
      <polygon points="298,52 266,28 266,76" fill="#f3ebd8"/>
    </svg>`;
  } else if (guide === 'stick-knob') {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 256 256">
      <circle cx="128" cy="134" r="118" fill="#5e110e"/>
      <circle cx="128" cy="124" r="110" fill="#c4221d" stroke="#f3ebd8" stroke-width="12"/>
      <circle cx="128" cy="124" r="44" fill="#a81c18"/>
    </svg>`;
  } else if (
    guide === 'text-move-keys' ||
    guide === 'text-punch-key' ||
    guide === 'text-kick-key' ||
    guide === 'text-slide-hold' ||
    guide === 'text-hold-thumb'
  ) {
    const lines: [string, string] =
      guide === 'text-slide-hold'
        ? ['SLIDE AND HOLD', 'TO MOVE']
        : guide === 'text-hold-thumb'
        ? ['HOLD YOUR THUMB DOWN', 'TO KEEP RUNNING']
        : guide === 'text-move-keys'
        ? ['PRESS LEFT AND RIGHT', 'TO MOVE']
        : guide === 'text-punch-key'
          ? ['PRESS S', 'TO PUNCH ENEMIES']
          : ['PRESS D', 'TO KICK ENEMIES'];
    const vw = 1200;
    const vh = 200;
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${vw} ${vh}">
      <g font-family="DejaVu Sans" font-weight="bold" font-size="76" text-anchor="middle" letter-spacing="0" stroke="#28231e" stroke-width="14" paint-order="stroke" stroke-linejoin="round" fill="#f3ebd8">
        <text x="${vw / 2}" y="82">${lines[0]}</text>
        <text x="${vw / 2}" y="176">${lines[1]}</text>
      </g>
    </svg>`;
  } else if (guide.startsWith('key-')) {
    const parts = guide.split('-');
    const symbol = parts[1]!;
    const pressed = parts[2] === 'down';
    const base = pressed
      ? `<rect x="14" y="42" width="228" height="202" rx="40" fill="#5e110e"/>
         <rect x="20" y="34" width="216" height="196" rx="34" fill="#c4221d" stroke="#f3ebd8" stroke-width="7"/>`
      : `<rect x="14" y="24" width="228" height="220" rx="40" fill="#1b1918"/>
         <rect x="20" y="14" width="216" height="202" rx="34" fill="#2d2b29" stroke="#b8986c" stroke-width="6"/>`;
    const dy = pressed ? 18 : 0;
    let inner = '';
    if (symbol === 'left') {
      inner = `<polygon points="62,${115 + dy} 128,${64 + dy} 128,${94 + dy} 190,${94 + dy} 190,${136 + dy} 128,${136 + dy} 128,${166 + dy}" fill="#f3ebd8"/>`;
    } else if (symbol === 'right') {
      inner = `<polygon points="194,${115 + dy} 128,${64 + dy} 128,${94 + dy} 66,${94 + dy} 66,${136 + dy} 128,${136 + dy} 128,${166 + dy}" fill="#f3ebd8"/>`;
    } else {
      inner = `<text x="128" y="${158 + dy}" text-anchor="middle" font-family="DejaVu Sans" font-weight="bold" font-size="126" fill="#f3ebd8">${symbol.toUpperCase()}</text>`;
    }
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 256 256">${base}${inner}</svg>`;
  } else {
    const tile = `<rect x="8" y="8" width="240" height="240" rx="44" fill="#282625"/>`;
    // Simple primitives (polygon/rect/circle) so ImageMagick's built-in SVG renders identically everywhere.
    const notes = (fill: string) => `<g fill="${fill}">
      <polygon points="100,72 198,52 198,82 100,102"/>
      <rect x="100" y="72" width="18" height="104"/>
      <rect x="180" y="54" width="18" height="104"/>
      <circle cx="92" cy="178" r="24"/>
      <circle cx="172" cy="162" r="24"/>
    </g>`;
    // Four L-shaped corner brackets (each two rects), mirrored into the four corners of the tile.
    const brackets = (corner: number, armLength: number, inward: boolean) => {
      const t = 22;
      const parts: string[] = [];
      for (const [fx, fy] of [
        [false, false],
        [true, false],
        [false, true],
        [true, true],
      ] as const) {
        const mx = (x: number, w: number) => (fx ? 256 - x - w : x);
        const my = (y: number, h: number) => (fy ? 256 - y - h : y);
        // Outward: the bracket's corner sits at (corner, corner) and its arms run toward the centre.
        // Inward: the corner sits at (corner + armLength - t, ...) and its arms run back toward the tile edge.
        const c = inward ? corner + armLength - t : corner;
        parts.push(`<rect x="${mx(corner, armLength)}" y="${my(c, t)}" width="${armLength}" height="${t}"/>`);
        parts.push(`<rect x="${mx(c, t)}" y="${my(corner, armLength)}" width="${t}" height="${armLength}"/>`);
      }
      return `<g fill="#f3ebd8">${parts.join('')}</g>`;
    };
    let inner = '';
    if (guide === 'fullscreen-enter') {
      inner = brackets(52, 66, false);
    } else if (guide === 'fullscreen-exit') {
      inner = brackets(52, 66, true);
    } else if (guide === 'x-tile') {
      inner = `<path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" transform="translate(41.3 41.6) scale(7.2)" fill="#f3ebd8"/>`;
    } else if (guide === 'sound-on') {
      inner = notes('#f3ebd8');
    } else {
      // Single bold diagonal slash polygon from upper-left to lower-right over dimmed notes.
      inner = `${notes('#8e8478')}
        <polygon points="50,66 66,50 206,190 190,206" fill="#c4221d"/>`;
    }
    svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 256 256">${tile}${inner}</svg>`;
  }
  const svgPath = `${cache}/guide-${guide}.svg`;
  const pngPath = `${cache}/guide-${guide}.png`;
  await Bun.write(svgPath, svg);
  await Bun.$`magick -depth 8 -background none ${svgPath} png32:${pngPath}`.quiet();
  return PNG.sync.read(Buffer.from(await Bun.file(pngPath).bytes()));
}

/** Paint a 1376x768 layout card of the Original sprites on flat chroma-key green (#00ff00). */
async function buildCard(job: UiJob): Promise<string> {
  const card = new PNG({ width: CARD_W, height: CARD_H });
  for (let i = 0; i < card.data.length; i += 4) {
    card.data[i] = KEY_RGB[0];
    card.data[i + 1] = KEY_RGB[1];
    card.data[i + 2] = KEY_RGB[2];
    card.data[i + 3] = 255;
  }

  for (const slot of job.slots) {
    if (slot.cardGuide) {
      const [cx, cy, cw, ch] = slot.cell;
      // The thumbstick's pieces are sized like the scoreboard's: their card guide keeps customSize's shape.
      const isScoreboard = slot.cardGuide.startsWith('scoreboard-') || slot.cardGuide.startsWith('stick-');
      const isPromptRect =
        slot.cardGuide === 'prompt-panel' ||
        slot.cardGuide.startsWith('btn-') ||
        slot.cardGuide === 'text-leave-title' ||
        slot.cardGuide === 'text-leave-body' ||
        slot.cardGuide === 'text-your-name';
      const isTextBanner = slot.cardGuide.startsWith('text-') && !isPromptRect;
      const rectScale = (isScoreboard || isPromptRect) && slot.customSize
        ? Math.min(
            (cw - (isScoreboard ? 24 : 40)) / slot.customSize[0],
            (ch - (isScoreboard ? 24 : 32)) / slot.customSize[1],
            slot.cardScale,
          )
        : 0;
      const gw =
        isScoreboard || isPromptRect
          ? Math.round(slot.customSize![0] * rectScale)
          : isTextBanner
            ? Math.min(cw - 40, Math.round((slot.customSize?.[0] ?? 400) * slot.cardScale))
            : Math.min(cw - 40, ch - 40, Math.round(76 * slot.cardScale));
      const gh =
        isScoreboard || isPromptRect
          ? Math.round(slot.customSize![1] * rectScale)
          : isTextBanner
            ? Math.min(ch - 24, Math.round((slot.customSize?.[1] ?? 70) * slot.cardScale))
            : gw;
      const guideImg = await renderCardGuide(slot.cardGuide, gw, gh);
      const ox = cx + Math.round((cw - gw) / 2);
      const oy = cy + Math.round((ch - gh) / 2);
      for (let dy = 0; dy < gh; dy++) {
        const ty = oy + dy;
        if (ty < 0 || ty >= CARD_H) continue;
        for (let dx = 0; dx < gw; dx++) {
          const tx = ox + dx;
          if (tx < 0 || tx >= CARD_W) continue;
          const si = (dy * gw + dx) * 4;
          const a = guideImg.data[si + 3]! / 255;
          if (a <= 0) continue;
          const di = (ty * CARD_W + tx) * 4;
          card.data[di] = Math.round(guideImg.data[si]! * a + card.data[di]! * (1 - a));
          card.data[di + 1] = Math.round(guideImg.data[si + 1]! * a + card.data[di + 1]! * (1 - a));
          card.data[di + 2] = Math.round(guideImg.data[si + 2]! * a + card.data[di + 2]! * (1 - a));
        }
      }
      continue;
    }

    const spec = orig.sprites[slot.cardSprite ?? slot.sprite];
    if (!spec) throw new Error(`Unknown sprite in ${job.name}: ${slot.cardSprite ?? slot.sprite}`);
    const frameIdx = slot.frame ?? 0;
    const region = spec.frames[frameIdx];
    if (!region) throw new Error(`Missing frame ${frameIdx} for ${slot.sprite}`);
    const page = atlasPages[region.page]!;

    // Measure non-transparent painted bounds so the sprite is centered cleanly in its cell.
    let x0 = region.w,
      y0 = region.h,
      x1 = -1,
      y1 = -1;
    for (let y = 0; y < region.h; y++) {
      for (let x = 0; x < region.w; x++) {
        if (page.data[((region.y + y) * page.width + (region.x + x)) * 4 + 3]! > 8) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    const pw = x1 - x0 + 1;
    const ph = y1 - y0 + 1;
    const sx = slot.cardScale;
    const sy = slot.cardScaleY ?? slot.cardScale;
    const dw = Math.round(pw * sx);
    const dh = Math.round(ph * sy);
    const [cx, cy, cw, ch] = slot.cell;
    const ox = cx + Math.round((cw - dw) / 2);
    const oy = cy + Math.round((ch - dh) / 2);

    // Optional opaque dark guide bar for semi-transparent Original plaques (e.g. s_button_tutorial).
    if (slot.cardBarScaleY) {
      const barH = Math.round(dh * slot.cardBarScaleY);
      const barOy = cy + Math.round((ch - barH) / 2);
      const r = Math.max(4, Math.round(barH * 0.12));
      for (let dy = 0; dy < barH; dy++) {
        const ty = barOy + dy;
        if (ty < 0 || ty >= CARD_H) continue;
        for (let dx = 0; dx < dw; dx++) {
          const tx = ox + dx;
          if (tx < 0 || tx >= CARD_W) continue;
          const cxCorner = dx < r ? r - 1 - dx : dx >= dw - r ? dx - (dw - r) : 0;
          const cyCorner = dy < r ? r - 1 - dy : dy >= barH - r ? dy - (barH - r) : 0;
          if (cxCorner > 0 && cyCorner > 0 && cxCorner * cxCorner + cyCorner * cyCorner > r * r) continue;
          const di = (ty * CARD_W + tx) * 4;
          card.data[di] = 52;
          card.data[di + 1] = 50;
          card.data[di + 2] = 48;
        }
      }
    }

    if (slot.cardGlyphScale) {
      // Segment opaque glyph components (alpha > 128) and scale each uniformly while keeping the
      // outer horizontal span pinned, widening letter spacing so 3D bevels land on the Original aspect.
      const glyphMask = new Uint8Array(pw * ph);
      const labels = new Int32Array(pw * ph);
      interface GlyphComp {
        id: number;
        gx0: number;
        gy0: number;
        gx1: number;
        gy1: number;
      }
      const comps: GlyphComp[] = [];
      for (let py = 0; py < ph; py++) {
        for (let px = 0; px < pw; px++) {
          const si = ((region.y + y0 + py) * page.width + (region.x + x0 + px)) * 4;
          if (page.data[si + 3]! > 128) glyphMask[py * pw + px] = 1;
        }
      }
      const stack: number[] = [];
      for (let start = 0, id = 0; start < pw * ph; start++) {
        if (!glyphMask[start] || labels[start]) continue;
        id++;
        let gx0 = pw,
          gy0 = ph,
          gx1 = -1,
          gy1 = -1;
        labels[start] = id;
        stack.push(start);
        while (stack.length) {
          const p = stack.pop()!;
          const px = p % pw;
          const py = (p / pw) | 0;
          if (px < gx0) gx0 = px;
          if (px > gx1) gx1 = px;
          if (py < gy0) gy0 = py;
          if (py > gy1) gy1 = py;
          for (const [nx, ny] of [
            [px - 1, py],
            [px + 1, py],
            [px, py - 1],
            [px, py + 1],
          ] as const) {
            if (nx < 0 || ny < 0 || nx >= pw || ny >= ph) continue;
            const ni = ny * pw + nx;
            if (!glyphMask[ni] || labels[ni]) continue;
            labels[ni] = id;
            stack.push(ni);
          }
        }
        comps.push({ id, gx0, gy0, gx1, gy1 });
      }

      const gScale = sx * slot.cardGlyphScale;
      let minGx0 = pw,
        maxGx1 = -1;
      for (const c of comps) {
        if (c.gx0 < minGx0) minGx0 = c.gx0;
        if (c.gx1 > maxGx1) maxGx1 = c.gx1;
      }
      const leftLimit = ox + minGx0 * sx;
      const rightLimit = ox + (maxGx1 + 1) * sx;
      let cMin = Infinity,
        cMax = -Infinity,
        hMin = 0,
        hMax = 0;
      for (const c of comps) {
        const ccx = (c.gx0 + c.gx1 + 1) / 2;
        const halfW = ((c.gx1 - c.gx0 + 1) * gScale) / 2;
        if (ccx < cMin) {
          cMin = ccx;
          hMin = halfW;
        }
        if (ccx > cMax) {
          cMax = ccx;
          hMax = halfW;
        }
      }
      const dstMin = leftLimit + hMin;
      const dstMax = rightLimit - hMax;
      const midY = ph / 2;

      for (const c of comps) {
        const gw = c.gx1 - c.gx0 + 1;
        const gh = c.gy1 - c.gy0 + 1;
        const gdw = Math.max(1, Math.round(gw * gScale));
        const gdh = Math.max(1, Math.round(gh * gScale));
        const ccx = (c.gx0 + c.gx1 + 1) / 2;
        const ccy = (c.gy0 + c.gy1 + 1) / 2;
        const t = cMax > cMin ? (ccx - cMin) / (cMax - cMin) : 0.5;
        const destCx = dstMin + t * (dstMax - dstMin);
        const destCy = oy + dh / 2 + (ccy - midY) * gScale;
        const gox = Math.round(destCx - gdw / 2);
        const goy = Math.round(destCy - gdh / 2);

        for (let dy = 0; dy < gdh; dy++) {
          const ty = goy + dy;
          if (ty < 0 || ty >= CARD_H) continue;
          const localY = c.gy0 + Math.min(gh - 1, Math.floor((dy + 0.5) / gScale));
          for (let dx = 0; dx < gdw; dx++) {
            const tx = gox + dx;
            if (tx < 0 || tx >= CARD_W) continue;
            const localX = c.gx0 + Math.min(gw - 1, Math.floor((dx + 0.5) / gScale));
            if (labels[localY * pw + localX] !== c.id) continue;
            const si = ((region.y + y0 + localY) * page.width + (region.x + x0 + localX)) * 4;
            const a = page.data[si + 3]! / 255;
            const di = (ty * CARD_W + tx) * 4;
            card.data[di] = Math.round(page.data[si]! * a + card.data[di]! * (1 - a));
            card.data[di + 1] = Math.round(page.data[si + 1]! * a + card.data[di + 1]! * (1 - a));
            card.data[di + 2] = Math.round(page.data[si + 2]! * a + card.data[di + 2]! * (1 - a));
          }
        }
      }
      continue;
    }

    // Composite onto flat green using nearest-neighbor from the Original sprite (preserving crisp shapes).
    for (let dy = 0; dy < dh; dy++) {
      const ty = oy + dy;
      if (ty < 0 || ty >= CARD_H) continue;
      const srcY = y0 + Math.min(ph - 1, Math.floor((dy + 0.5) / sy));
      for (let dx = 0; dx < dw; dx++) {
        const tx = ox + dx;
        if (tx < 0 || tx >= CARD_W) continue;
        const srcX = x0 + Math.min(pw - 1, Math.floor((dx + 0.5) / sx));
        const si = ((region.y + srcY) * page.width + (region.x + srcX)) * 4;
        const a = page.data[si + 3]! / 255;
        if (a <= 0) continue;
        const di = (ty * CARD_W + tx) * 4;
        card.data[di] = Math.round(page.data[si]! * a + card.data[di]! * (1 - a));
        card.data[di + 1] = Math.round(page.data[si + 1]! * a + card.data[di + 1]! * (1 - a));
        card.data[di + 2] = Math.round(page.data[si + 2]! * a + card.data[di + 2]! * (1 - a));
      }
    }
  }

  const path = `${cache}/card-${job.name}.png`;
  await Bun.write(path, PNG.sync.write(card));
  return path;
}

async function resolveRef(rel: string): Promise<string> {
  const full = `${root}/${rel}`;
  if (await Bun.file(full).exists()) return full;
  const webp = full.replace(/\.png$/, '.webp');
  if (await Bun.file(webp).exists()) return webp;
  throw new Error(`Missing reference image: ${rel}`);
}

async function runJob(job: UiJob): Promise<string> {
  const webpTarget = `${outDir}/${job.name}.webp`;
  const pngTarget = `${outDir}/${job.name}.png`;
  if (!force && ((await Bun.file(webpTarget).exists()) || (await Bun.file(pngTarget).exists()))) {
    return `skip ${job.name}`;
  }
  const logoRef = await resolveRef(`${LOGO_REF}.png`);
  const cardPath = await buildCard(job);
  const extraRefs = await Promise.all((job.extraRefs ?? []).map(resolveRef));
  const refs = [logoRef, cardPath, ...extraRefs];

  for (let attempt = 1; attempt <= 3; attempt++) {
    const p = Bun.spawn(
      [
        'ai',
        'image',
        job.prompt,
        ...refs.flatMap((r) => ['-i', r]),
        '-m',
        MODEL,
        '--aspect-ratio',
        '16:9',
        '--provider-options',
        optionsPath,
        '-o',
        pngTarget,
        '--api',
        'generateText',
        '--no-preview',
        '--timeout',
        '210',
        '--max-retries',
        '0',
      ],
      { stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' },
    );
    const [code, err] = await Promise.all([p.exited, new Response(p.stderr).text()]);
    if (code === 0 && (await Bun.file(pngTarget).exists())) {
      // Lossless WebP preserves the flat #00ff00 key colour cleanly for scripts/ui-build.ts.
      await Bun.$`magick ${pngTarget} -define webp:lossless=true ${webpTarget}`.quiet();
      const refNames = [`${LOGO_REF}.webp`, `card:${job.name}`, ...(job.extraRefs ?? [])];
      await Bun.write(
        `${outDir}/${job.name}.prompt.txt`,
        `${job.prompt}\n\nrefs: ${refNames.join(', ')}\nmodel: ${MODEL}, 16:9, 2K\n`,
      );
      return `ok   ${job.name}`;
    }
    console.error(
      `retry ${job.name} (${attempt}): ${err
        .split('\n')
        .filter((l) => !/Warning|trace-warnings/.test(l))
        .join(' ')
        .slice(0, 300)}`,
    );
  }
  return `FAIL ${job.name}`;
}

const selected = jobs.filter((j) => !filters.length || filters.some((f) => j.name.includes(f)));
if (!selected.length) {
  console.error(`No jobs matched: ${filters.join(', ')}`);
  process.exit(1);
}

// A job that takes another selected job's sheet as a reference waits for it: those run second.
const selectedSheets = new Set(selected.map((j) => `concept-art/renders/08-ui/${j.name}.webp`));
const dependent = (j: UiJob) => (j.extraRefs ?? []).some((ref) => selectedSheets.has(ref));
let failed = 0;
for (const phase of [selected.filter((j) => !dependent(j)), selected.filter(dependent)]) {
  const queue = [...phase];
  await Promise.all(
    Array.from({ length: Math.min(4, queue.length) }, async () => {
      for (let j = queue.shift(); j; j = queue.shift()) {
        const result = await runJob(j);
        if (result.startsWith('FAIL')) failed++;
        console.log(result);
      }
    }),
  );
}
// A failed sheet must stop a chained `ui:build` from repacking the sheet it was meant to replace.
if (failed) process.exit(1);
