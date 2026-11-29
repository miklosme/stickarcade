// Print the sheep measurements per frame: fleece rotation, head pieces and leg strokes.
//   bun scripts/rig-sheep-probe.ts <sprite>
import { Frame, fleeceAngle, freeBlack, stroke, simplify, mean, fmt, rot, sub } from './rig-sheep-lib';

const sprite = process.argv[2]!;
const ref = new Frame('s_sheep_run', 1);
for (let i = 0; i < Frame.count(sprite); i++) {
  const fr = new Frame(sprite, i);
  const c = mean(fr.points(fr.white));
  const a = fleeceAngle(ref, fr);
  const free = freeBlack(fr);
  const comps = fr.components(free).filter((c) => c.length >= 8);
  console.log(`== ${sprite} ${i} body${fmt(c)} angle ${a.deg} (fit ${a.score.toFixed(3)})`);
  const band = fr.dilate(fr.white, 18);
  const bandBlack = fr.black.map((v, k) => (v && band[k] ? 1 : 0));
  for (const comp of comps) {
    const core = fr.erode(fr.mask(comp), 5).reduce((s, v) => s + v, 0);
    const s = stroke(fr, comp, bandBlack);
    const local = (p: [number, number]) => fmt(rot(sub(p, c), -a.deg));
    const xs = comp.map((p) => p[0]),
      ys = comp.map((p) => p[1]);
    console.log(
      `  n${comp.length} core${core} bbox ${Math.min(...xs)},${Math.min(...ys)}-${Math.max(...xs)},${Math.max(...ys)} c${fmt(mean(comp))} root${fmt(s.root)} end${fmt(s.end)} poly ${simplify(s.line, 1.2).map(fmt).join(' ')}  local root${local(s.root)} end${local(s.end)}`,
    );
  }
}
