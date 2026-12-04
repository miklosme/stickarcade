// Load a Surge XT factory patch into a track of a saved REAPER project.
//
//   bun scripts/reaper-surge-patch.ts <project.RPP> <track name> <patch>
//
// <patch> is a path under ~/.local/share/surge-xt/, e.g. "patches_factory/Pads/Sawteeth.fxp".
// Surge XT doesn't expose its patches as REAPER presets, so this rewrites the plugin state of the
// first Surge XT on the track: REAPER keeps a VST3's state in the project as base64 (a header line
// with the state sizes, the component state, the controller state), and Surge's component state is
// the .fxp's patch data (from byte 60) between an 8-byte size header and JUCE's private-data tail.
//
// The project must be saved in REAPER first and reopened afterwards (from a script, with
// `reaper.Main_openProject("noprompt:<path>")`), since REAPER doesn't watch the file.
const [rppPath, trackName, patch] = process.argv.slice(2);
if (!rppPath || !trackName || !patch) {
  console.error('usage: bun scripts/reaper-surge-patch.ts <project.RPP> <track name> <patch>');
  process.exit(1);
}
const fxpFile = Bun.file(`${process.env.HOME}/.local/share/surge-xt/${patch}`);
if (!(await fxpFile.exists())) {
  console.error(`no patch ${fxpFile.name}`);
  process.exit(1);
}
const fxp = new Uint8Array(await fxpFile.arrayBuffer());
const data = fxp.subarray(60);
const magic = new TextEncoder().encode('JUCEPrivateData');
const tail = new Uint8Array(16 + magic.length + 8);
tail.set(magic, 16);
const comp = new Uint8Array(8 + data.length + tail.length);
const view = new DataView(comp.buffer);
view.setUint32(0, data.length + tail.length - 8, true);
view.setUint32(4, 1, true);
comp.set(data, 8);
comp.set(tail, 8 + data.length);

const rpp = await Bun.file(rppPath).text();
const lines = rpp.split('\n');
const trackStart = lines.findIndex((l, i) => l.trim() === `NAME ${trackName}` && lines[i - 1]?.trim().startsWith('<TRACK'));
const vst = lines.findIndex((l, i) => i > trackStart && l.trim().startsWith('<VST "VST3i: Surge XT'));
const nextTrack = lines.findIndex((l, i) => i > trackStart && l.trim().startsWith('<TRACK'));
if (trackStart < 0 || vst < 0 || (nextTrack > 0 && vst > nextTrack)) {
  console.error(`no Surge XT on a track named "${trackName}" in ${rppPath}`);
  process.exit(1);
}
const close = lines.findIndex((l, i) => i > vst && l.trim() === '>');
const indent = lines[vst + 1]!.match(/^\s*/)![0];
const header = Buffer.from(lines[vst + 1]!.trim(), 'base64');
header.writeUInt32LE(comp.length, 20 * 4);       // the component state's size
const b64 = Buffer.from(comp).toString('base64');
const body = [header.toString('base64')];
for (let i = 0; i < b64.length; i += 128) body.push(b64.slice(i, i + 128));
body.push(lines[close - 1]!.trim());               // controller state, unchanged
lines.splice(vst + 1, close - vst - 1, ...body.map((l) => indent + l));
await Bun.write(rppPath, lines.join('\n'));
const name = new TextDecoder().decode(fxp.subarray(0x1c, 0x1c + 28)).replace(/\0.*$/s, '');
console.log(`${trackName}: Surge XT patch "${name}" (${patch})`);
