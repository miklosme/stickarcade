// Concept-art stand-ins for the greenery layers: each plant is cut out of its concept render
// (concept-art/renders/03-objects/{cypresses,hedges,trees}) and put where the matching plant stands in
// the game's background layer, scaled to that plant's height. The renders space their plants a little
// differently from the layers; this keeps the game's layout. Used by scripts/scene-widget.ts.
//
// The hedge render is one stretch of bg_bigbushes (columns 300..925, see concept-art/tools/cards.ts);
// it is stretched over those columns and mirrored copies fill the rest of the band.
import { PNG } from 'pngjs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
type Region = { page: number; x: number; y: number; w: number; h: number };
type Box = { x0: number; y0: number; x1: number; y1: number; n: number };
const K = 2; // the stand-in layers are drawn at twice the layer's resolution

async function readRender(name: string): Promise<PNG> {
  const base = `${root}/concept-art/renders/03-objects/${name}`;
  if (await Bun.file(`${base}.png`).exists()) return PNG.sync.read(Buffer.from(await Bun.file(`${base}.png`).arrayBuffer()));
  // a fresh clone has only the WebP copy
  const tmp = `${root}/.cache/viewer/${name}-render.png`;
  await Bun.$`magick ${base}.webp ${tmp}`.quiet();
  return PNG.sync.read(Buffer.from(await Bun.file(tmp).arrayBuffer()));
}

// Alpha of a render: how far each pixel is from the studio backdrop. The backdrop is a vertical
// gradient, sampled per row in the outer columns; everything from the ground strip down is cut.
function cutout(img: PNG) {
  const { width: W, height: H, data } = img;
  const px = (x: number, y: number) => [data[(y * W + x) * 4]!, data[(y * W + x) * 4 + 1]!, data[(y * W + x) * 4 + 2]!];
  const dist = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  // the ground strip: the first row, low in the frame, that is mostly olive-brown ground
  let ground = H;
  for (let y = Math.floor(H * 0.8); y < H && ground === H; y++) {
    let n = 0;
    for (let x = 0; x < W; x += 8) {
      const [r, g, b] = px(x, y);
      if (b! < g! - 40 && r! >= g! - 15 && g! > 90) n++;
    }
    if (n / Math.ceil(W / 8) > 0.3) ground = y - 1;
  }
  const alpha = new Float32Array(W * H);
  for (let y = 0; y < ground; y++) {
    const l = px(2, y),
      r = px(W - 3, y);
    for (let x = 0; x < W; x++) {
      const t = x / (W - 1);
      const bg = [l[0]! + (r[0]! - l[0]!) * t, l[1]! + (r[1]! - l[1]!) * t, l[2]! + (r[2]! - l[2]!) * t];
      const d = dist(px(x, y), bg);
      // a tight edge: the renders rim-light their plants, and a loose cut keeps a pale fringe
      alpha[y * W + x] = Math.min(1, Math.max(0, (d - 40) / 30));
    }
  }
  return { alpha, ground };
}

// Connected blobs of a mask (8-neighbour), left to right, ignoring specks.
function blobs(W: number, H: number, on: (i: number) => boolean, min = 150): Box[] {
  const seen = new Uint8Array(W * H);
  const out: Box[] = [];
  for (let i = 0; i < W * H; i++) {
    if (seen[i] || !on(i)) continue;
    const b: Box = { x0: W, y0: H, x1: -1, y1: -1, n: 0 };
    const stack = [i];
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!;
      const x = j % W,
        y = (j / W) | 0;
      b.n++;
      if (x < b.x0) b.x0 = x;
      if (x > b.x1) b.x1 = x;
      if (y < b.y0) b.y0 = y;
      if (y > b.y1) b.y1 = y;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx,
            yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const k = yy * W + xx;
          if (!seen[k] && on(k)) {
            seen[k] = 1;
            stack.push(k);
          }
        }
    }
    if (b.n >= min) out.push(b);
  }
  return out.sort((a, b) => a.x0 - b.x0);
}

// Draw src[box] (with its alpha) into dst at (dx, dy) with size (dw, dh), bilinear, optionally mirrored.
function draw(dst: PNG, src: PNG, a: Float32Array, box: Box, dx: number, dy: number, dw: number, dh: number, flip = false) {
  const sw = box.x1 - box.x0 + 1,
    sh = box.y1 - box.y0 + 1;
  for (let y = Math.max(0, Math.floor(dy)); y < Math.min(dst.height, Math.ceil(dy + dh)); y++)
    for (let x = Math.max(0, Math.floor(dx)); x < Math.min(dst.width, Math.ceil(dx + dw)); x++) {
      let u = ((x + 0.5 - dx) / dw) * sw - 0.5;
      const v = ((y + 0.5 - dy) / dh) * sh - 0.5;
      if (flip) u = sw - 1 - u;
      if (u < -0.5 || v < -0.5 || u > sw - 0.5 || v > sh - 0.5) continue;
      const u0 = Math.max(0, Math.min(sw - 1, Math.floor(u))),
        v0 = Math.max(0, Math.min(sh - 1, Math.floor(v)));
      const u1 = Math.min(sw - 1, u0 + 1),
        v1 = Math.min(sh - 1, v0 + 1);
      const fu = Math.max(0, Math.min(1, u - u0)),
        fv = Math.max(0, Math.min(1, v - v0));
      let A = 0;
      const C = [0, 0, 0];
      for (const [uu, vv, w] of [
        [u0, v0, (1 - fu) * (1 - fv)],
        [u1, v0, fu * (1 - fv)],
        [u0, v1, (1 - fu) * fv],
        [u1, v1, fu * fv],
      ] as const) {
        const si = (box.y0 + vv) * src.width + box.x0 + uu;
        const al = a[si]! * w;
        A += al;
        for (let c = 0; c < 3; c++) C[c] = C[c]! + src.data[si * 4 + c]! * al;
      }
      if (A <= 0.001) continue;
      const di = (y * dst.width + x) * 4,
        da = dst.data[di + 3]! / 255,
        oa = A + da * (1 - A);
      for (let c = 0; c < 3; c++) dst.data[di + c] = Math.round((C[c]! + dst.data[di + c]! * da * (1 - A)) / oa);
      dst.data[di + 3] = Math.round(oa * 255);
    }
}

function layerBlobs(pages: PNG[], r: Region) {
  const src = pages[r.page]!;
  return blobs(r.w, r.h, (i) => src.data[((r.y + ((i / r.w) | 0)) * src.width + r.x + (i % r.w)) * 4 + 3]! > 100, 40);
}

const dataUrl = (img: PNG) => 'data:image/png;base64,' + PNG.sync.write(img).toString('base64');

export async function conceptLayers(original: any, pages: PNG[]) {
  const out: Record<string, { url: string; w: number; h: number; note: string }> = {};
  // Trees and cypresses: one render plant per layer plant, matched left to right.
  for (const [layer, render] of [
    ['bg_trees', 'trees'],
    ['bg_thujas', 'cypresses'],
  ] as const) {
    const r: Region = original.backgrounds[layer];
    const img = await readRender(render);
    const { alpha } = cutout(img);
    const rb = blobs(img.width, img.height, (i) => alpha[i]! > 0.5, 400);
    const lb = layerBlobs(pages, r);
    const dst = new PNG({ width: r.w * K, height: r.h * K });
    if (rb.length !== lb.length) throw new Error(`${render}: ${rb.length} plants in the render, ${lb.length} in ${layer}`);
    rb.forEach((p, i) => {
      const q = lb[i]!;
      const s = ((q.y1 - q.y0 + 1) * K) / (p.y1 - p.y0 + 1);
      const dw = (p.x1 - p.x0 + 1) * s,
        dh = (q.y1 - q.y0 + 1) * K;
      // a plant cut by the layer's right edge keeps its left edge; the others keep their middle
      const dx = q.x1 >= r.w - 1 ? q.x0 * K : ((q.x0 + q.x1 + 1) / 2) * K - dw / 2;
      draw(dst, img, alpha, p, dx, q.y0 * K, dw, dh);
    });
    out[layer] = { url: dataUrl(dst), w: r.w, h: r.h, note: `${rb.length} plants` };
  }
  // Hedges: the render is columns 300..925 of the band.
  {
    const r: Region = original.backgrounds.bg_bigbushes;
    const img = await readRender('hedges');
    const { alpha } = cutout(img);
    const all = blobs(img.width, img.height, (i) => alpha[i]! > 0.5, 400);
    const big = all.reduce((a, b) => (b.n > a.n ? b : a));
    const p = { ...big, x0: big.x0 + 16, x1: big.x1 - 16 }; // the render's ends are cut straight, with a pale seam
    const lb = layerBlobs(pages, r);
    const y0 = Math.min(...lb.map((b) => b.y0)),
      y1 = Math.max(...lb.map((b) => b.y1));
    const dst = new PNG({ width: r.w * K, height: r.h * K });
    const span = (925 - 300) * K;
    // mirrored copies either side, so the joins meet their own reflection
    for (let k = -2; k <= 2; k++)
      draw(dst, img, alpha, p, 300 * K + k * span, y0 * K, span, (y1 - y0 + 1) * K, k % 2 !== 0);
    out.bg_bigbushes = { url: dataUrl(dst), w: r.w, h: r.h, note: 'stretch 300..925, mirrored' };
  }
  return out;
}
