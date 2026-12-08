import { afterEach, expect, mock, test } from 'bun:test';
import { GameMusic, MUSIC_LEVEL } from './music';
import type { Song } from '../music/levels';

const song: Song = {
  title: 'Test',
  subtitle: '',
  stepsPerBar: 16,
  bars: 4,
  bpm: 120,
  chords: ['Em', 'Em', 'C', 'B'],
  stems: [
    { id: 'synths', label: 'Synths', hint: '' },
    { id: 'drums', label: 'Drums', hint: '' },
    { id: 'drums-bonus', label: 'Drums (bonus)', hint: '', state: 'bonus', replaces: 'drums' },
    { id: 'halo', label: 'Halo', hint: '', state: 'immortal', level: 0.8 },
  ],
  intensity: { value: 1, levels: (i) => ({ synths: 1, drums: i }), label: () => '' },
  immortal: { highpass: 400, mute: ['drums'] },
  bonus: { intensity: 0.75, rate: 1.5 },
};

const param = (value = 0) => ({
  value,
  target: value,
  setTargetAtTime: mock(function (this: { target: number }, v: number) {
    this.target = v;
  }),
  cancelScheduledValues: mock(() => {}),
  setValueAtTime: mock(() => {}),
  linearRampToValueAtTime: mock(function (this: { target: number }, v: number) {
    this.target = v;
  }),
});
const gainNode = () => ({ gain: param(1), connect: mock((to: unknown) => to) });
const filterNode = () => ({ type: '', frequency: param(350), connect: mock((to: unknown) => to) });
const sourceNode = () => ({
  buffer: null as unknown,
  loop: false,
  loopStart: 0,
  loopEnd: 0,
  playbackRate: param(1),
  connect: mock(() => {}),
  start: mock((_when: number) => {}),
  stop: mock(() => {}),
});
class FakeContext {
  currentTime = 10;
  destination = {};
  gains: ReturnType<typeof gainNode>[] = [];
  sources: ReturnType<typeof sourceNode>[] = [];
  filters: ReturnType<typeof filterNode>[] = [];
  createGain() {
    const node = gainNode();
    this.gains.push(node);
    return node;
  }
  createBiquadFilter() {
    const node = filterNode();
    this.filters.push(node);
    return node;
  }
  createBufferSource() {
    const node = sourceNode();
    this.sources.push(node);
    return node;
  }
  decodeAudioData = mock(async () => ({}) as AudioBuffer);
}

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

async function started() {
  globalThis.fetch = mock(async () => new Response(new Uint8Array([1, 2]))) as unknown as typeof fetch;
  const music = new GameMusic(song, 'test');
  const context = new FakeContext();
  await music.preload();
  expect(music.bar).toBe(-1);
  music.attach(context as unknown as AudioContext, context.destination as AudioNode);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { music, context };
}

test('every stem starts at the same instant and loops over exactly one loop', async () => {
  const { music, context } = await started();
  expect(context.sources).toHaveLength(song.stems.length);
  const when = context.sources[0]!.start.mock.calls[0]![0];
  for (const source of context.sources) {
    expect(source.start.mock.calls).toEqual([[when]]);
    expect(source.loop).toBe(true);
    expect(source.loopEnd).toBe(8); // 4 bars at 120 BPM
  }
  context.currentTime = when + 5; // 2 s a bar
  expect(music.bar).toBe(2);
  // At one and a half times the speed the bars pass that much faster.
  music.update({ intensity: 0, bonus: true, immortal: false, muffle: 0 });
  context.currentTime += 4.2;
  expect(music.bar).toBe(5);
});

test('the mix moves stem levels and filters, and never restarts a stem', async () => {
  const { music, context } = await started();
  const [bus, synths, drums, drumsBonus, halo] = context.gains;
  const [lowpass, highpass] = context.filters;
  music.update({ intensity: 0.5, bonus: false, immortal: false, muffle: 0 });
  expect([synths!.gain.target, drums!.gain.target, drumsBonus!.gain.target, halo!.gain.target]).toEqual([
    1, 0.5, 0, 0,
  ]);
  expect(bus!.gain.target).toBe(MUSIC_LEVEL);
  // Bonus: the variant plays in place of its stem, at the bonus intensity, and the song speeds up.
  music.update({ intensity: 0.5, bonus: true, immortal: false, muffle: 0 });
  expect([drums!.gain.target, drumsBonus!.gain.target, halo!.gain.target]).toEqual([0, 0.75, 0]);
  for (const source of context.sources) expect(source.playbackRate.target).toBe(1.5);
  // Immortal on top: the muted stem and its variant are silent, the overlay plays.
  music.update({ intensity: 0.5, bonus: true, immortal: true, muffle: 0 });
  expect([drums!.gain.target, drumsBonus!.gain.target, halo!.gain.target]).toEqual([0, 0, 0.8]);
  expect(highpass!.frequency.target).toBe(400);
  music.update({ intensity: 0.5, bonus: false, immortal: false, muffle: 1 });
  expect(highpass!.frequency.target).toBe(20);
  for (const source of context.sources) expect(source.playbackRate.target).toBe(1);
  expect(lowpass!.frequency.target).toBeCloseTo(350);
  expect(bus!.gain.target).toBeLessThan(MUSIC_LEVEL);
  for (const source of context.sources) expect(source.start).toHaveBeenCalledTimes(1);
  // The same mix again schedules nothing new.
  const calls = drums!.gain.setTargetAtTime.mock.calls.length;
  music.update({ intensity: 0.5, bonus: false, immortal: false, muffle: 1 });
  expect(drums!.gain.setTargetAtTime.mock.calls.length).toBe(calls);
});

test('a stem that fails to load leaves the game without music, not with half a song', async () => {
  globalThis.fetch = mock(async (url: string) =>
    String(url).includes('halo') ? new Response('', { status: 404 }) : new Response(new Uint8Array([1])),
  ) as unknown as typeof fetch;
  const warn = console.warn;
  console.warn = () => {};
  const music = new GameMusic(song, 'test');
  const context = new FakeContext();
  await music.preload();
  console.warn = warn;
  music.attach(context as unknown as AudioContext, context.destination as AudioNode);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(context.sources).toHaveLength(0);
  expect(music.bar).toBe(-1);
});
