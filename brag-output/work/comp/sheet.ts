// Tile rendered stills into one contact sheet, two across.
//
//   bun brag-output/work/comp/sheet.ts out.jpg 20 60 100 ...     (frame numbers from stills/)
const [out, ...frames] = process.argv.slice(2);
const dir = `${import.meta.dir}/stills`;
const ins = frames.flatMap((f) => ['-i', `${dir}/f_${f.padStart(4, '0')}.jpg`]);
const n = frames.length;
const chain = `${frames.map((_, i) => `[${i}]`).join('')}concat=n=${n}:v=1:a=0,scale=960:-1,tile=2x${Math.ceil(n / 2)}`;
const p = Bun.spawn(['ffmpeg', '-v', 'error', '-y', ...ins, '-filter_complex', chain, '-frames:v', '1', '-q:v', '3', `${dir}/${out}`], {
  stderr: 'inherit',
});
await p.exited;
console.log(`${dir}/${out}`);
