// Neon Chainsaw: Hotline Miami meets metal. Made in REAPER through the reaper MCP server; the
// project is reaper/music/neon-chainsaw/neon-chainsaw.RPP and its stems are in
// public/music/neon-chainsaw/. MUSIC.md has the steps and the contract this `song` object fills.
//
// Score: 16 steps per bar, 16 bars, E minor at 136 BPM:
//   A1: Em Em C B | A2: Em Em C D | B1: Em G C B | B2: Am C B B
// Heavy industrial-stomp 80s gated-reverb drums fused with metal double-kick drive & dry floor-tom
// stomps, a rolling 16th-note darksynth bass with metallic upper grit, double-tracked hard-L/R
// rhythm guitars through the custom high-gain 4x12 amp JSFX, shimmering neon 16th arps + pumping
// analog pad, and a screaming synth-metal shred lead using E harmonic minor (D#) and Phrygian (F)
// accents.

const smooth = (a, b, x) => { const v = Math.min(1, Math.max(0, (x - a) / (b - a))); return v * v * (3 - 2 * v); };

const song = {
  title: 'Neon Chainsaw',
  subtitle: 'Hotline Miami × metal · E minor, 16 bars at 136 BPM, rendered in REAPER',
  stepsPerBar: 16,
  bars: 16,
  bpm: 136,
  chords: [
    'Em', 'Em', 'C', 'B',
    'Em', 'Em', 'C', 'D',
    'Em', 'G',  'C', 'B',
    'Am', 'C',  'B', 'B',
  ],
  stems: [
    { id: 'drums',   label: 'Drums',   hint: 'Heavy industrial-stomp kick & tight gated-reverb snare, gritty 8th hats, sparse crash & dry floor-tom stomps' },
    { id: 'bass',    label: 'Bass',    mono: true, hint: 'Rolling 16th-note Hotline Miami synthwave octave bass + distorted metal bass grit, pumping' },
    { id: 'guitars', label: 'Guitars', hint: 'Double-tracked hard-L/R metal rhythm chugs & power chords through 4×12 high-gain amp JSFX' },
    { id: 'synths',  label: 'Synths',  hint: 'Neon 16th-note VHS arpeggio with ping-pong delay + pumping dark Jupiter-8 pad' },
    { id: 'lead',    label: 'Lead',    hint: 'Screaming synth-metal shred melody with harmonic-minor (D♯) & Phrygian (F) hooks' },
    // State stems: silent until the game is in their state. They are muted in the REAPER project.
    { id: 'drums-bonus', label: 'Bonus drums', state: 'bonus', replaces: 'drums',
      hint: 'While the bonus power-up runs, in place of Drums: the same backbeat with answering snares and longer double-kick runs as the riff builds' },
    { id: 'halo', label: 'Halo', state: 'immortal',
      hint: 'While the player is immortal: a high choir and a delayed answer to the current lead phrase' },
  ],
  // Immortal, a weightless breakdown: no drums, no guitars, and no low end under the rest (Hz).
  // The moment the shield ends, everything slams back.
  immortal: { highpass: 300, mute: ['drums', 'guitars'] },
  // Bonus, overdrive: lift the current phrase a whole tone, even when the shield mutes the drums.
  bonus: { intensity: 0.35, rate: 2 ** (2 / 12) },
  // Game intensity 0..1: dark neon synths alone -> bass & drums -> metal guitars -> shred lead.
  intensity: {
    value: 0.9,
    levels: (i) => ({
      synths:  1 - 0.15 * i,
      drums:   smooth(0.08, 0.28, i),
      bass:    smooth(0.15, 0.35, i),
      guitars: smooth(0.35, 0.62, i),
      lead:    smooth(0.65, 0.92, i),
    }),
    label: (i) => (
      i < 0.12 ? 'neon prowl (synths only)'
      : i < 0.36 ? 'darksynth pulse (drums + bass)'
      : i < 0.66 ? 'metal unleashed (rhythm guitars)'
      : 'overdrive shred (full mix)'
    ),
  },
};
