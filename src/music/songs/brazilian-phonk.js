// Brazilian phonk: the first StickArcade Song. Made in REAPER through the reaper MCP
// server; the project is reaper/music/brazilian-phonk/brazilian-phonk.RPP and its preview stems
// are in reaper/music/brazilian-phonk/stems/. MUSIC.md has the steps and the contract this `song`
// object fills.
//
// Score: 16 steps per bar, 8 bars, G minor at 130 BPM: Gm Gm Gm Gm | Eb Eb F D. The baile funk
// kick on steps 1-4-7-11-13, an 808 locked to it, a pitched 808-cowbell riff with a dotted echo,
// a dark pad pumping against the kick, and a tension layer of saw stabs, shaker and sirens.

const smooth = (a, b, x) => { const v = Math.min(1, Math.max(0, (x - a) / (b - a))); return v * v * (3 - 2 * v); };

const song = {
  title: 'Brazilian phonk loop',
  subtitle: 'G minor, 8 bars at 130 BPM, rendered in REAPER',
  stepsPerBar: 16,
  bars: 8,
  bpm: 130,
  chords: ['Gm', 'Gm', 'Gm', 'Gm', 'E♭', 'E♭', 'F', 'D'],
  stems: [
    { id: 'drums', label: 'Drums', hint: '808 kit: baile funk kick, clap with a short room, hats, atabaque toms' },
    { id: 'bass', label: 'Bass', hint: 'Short distorted 808 locked to the kick' },
    { id: 'cowbell', label: 'Cowbell', hint: 'Pitched 808-cowbell riff with a dotted-eighth echo, pumping' },
    { id: 'pad', label: 'Pad', hint: 'Surge XT “Sawteeth” chords, low-passed, pumping against the kick' },
    { id: 'tension', label: 'Tension', hint: 'Surge XT saw stabs, 16th shaker, rising sirens, snare roll into the loop point' },
  ],
  // Game intensity 0..1 to stem levels: pad alone, then drums, bass, cowbell, tension.
  intensity: {
    value: 0.65,
    levels: (i) => ({
      pad: 1 - 0.35 * i,
      drums: smooth(0.05, 0.25, i),
      bass: smooth(0.2, 0.4, i),
      cowbell: smooth(0.4, 0.6, i),
      tension: smooth(0.7, 0.95, i),
    }),
    label: (i) => (i < 0.1 ? 'pad only' : i < 0.3 ? 'drums come in' : i < 0.5 ? 'bass comes in' : i < 0.7 ? 'cowbell riff' : 'tension layer'),
  },
};
