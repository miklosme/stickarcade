import { afterEach, expect, mock, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { GameMusic, MUSIC_LEVEL, pickMusicFormats } from './music';
import type { Song } from '../music/levels';
import { song as activeSong, songName as activeSongName } from './music-song';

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
  setValueAtTime: mock(function (this: { target: number }, v: number, _time: number) {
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
  decodeAudioData = mock(async (_buf: ArrayBuffer) => ({}) as AudioBuffer);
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
  expect(highpass!.frequency.setTargetAtTime).toHaveBeenLastCalledWith(400, context.currentTime, 0.005);
  expect(halo!.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.8, context.currentTime, 0.005);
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

test('pickMusicFormats prefers Safari-compatible AAC (.m4a) and falls back to Ogg Vorbis (.ogg)', () => {
  // Safari / iOS: AAC yes, Vorbis no.
  expect(pickMusicFormats((mime) => (mime.includes('mp4a') ? 'probably' : ''))).toEqual(['m4a']);
  // Chrome / Edge / Firefox: both supported -> prefer smaller .m4a, keep .ogg fallback.
  expect(pickMusicFormats(() => 'probably')).toEqual(['m4a', 'ogg']);
  // Open-source Chromium / minimal Linux without proprietary AAC: skip .m4a, load .ogg directly.
  expect(pickMusicFormats((mime) => (mime.includes('vorbis') ? 'probably' : ''))).toEqual(['ogg']);
  // Unknown probe: try .m4a first, then .ogg.
  expect(pickMusicFormats(() => '')).toEqual(['m4a', 'ogg']);
});

test('preload downloads just one complete set in the preferred format', async () => {
  for (const formats of [['m4a', 'ogg'], ['ogg']] as const) {
    const urls: string[] = [];
    globalThis.fetch = mock(async (url: string) => {
      urls.push(String(url));
      return new Response(new Uint8Array([1, 2]));
    }) as unknown as typeof fetch;
    const music = new GameMusic(song, 'test', formats);
    await music.preload();
    expect(urls).toHaveLength(song.stems.length);
    expect(urls.every((url) => url.endsWith(`.${formats[0]}`))).toBe(true);
  }
});

test('falls back to .ogg when .m4a fails to decode and still starts every stem in sync', async () => {
  const fetched: string[] = [];
  globalThis.fetch = mock(async (url: string) => {
    const s = String(url);
    fetched.push(s);
    // Distinguish format payloads by first byte: 1 = m4a, 2 = ogg.
    return new Response(new Uint8Array([s.endsWith('.m4a') ? 1 : 2]));
  }) as unknown as typeof fetch;
  const music = new GameMusic(song, 'test', ['m4a', 'ogg']);
  const context = new FakeContext();
  context.decodeAudioData = mock(async (buf: ArrayBuffer) => {
    if (new Uint8Array(buf)[0] === 1) throw new Error('AAC decode unsupported');
    return {} as AudioBuffer;
  });
  await music.preload();
  music.attach(context as unknown as AudioContext, context.destination as AudioNode);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(fetched.filter((u) => u.endsWith('.m4a'))).toHaveLength(song.stems.length);
  expect(fetched.filter((u) => u.endsWith('.ogg'))).toHaveLength(song.stems.length);
  expect(context.sources).toHaveLength(song.stems.length);
  const when = context.sources[0]!.start.mock.calls[0]![0];
  for (const source of context.sources) {
    expect(source.start.mock.calls).toEqual([[when]]);
    expect(source.loop).toBe(true);
    expect(source.loopStart).toBe(0);
    expect(source.loopEnd).toBe(8);
  }
});

test('the game ships both formats for the active stems and no source WAVs', () => {
  const root = resolve(import.meta.dir, '../..');
  expect([...new Bun.Glob('**/*.wav').scanSync(`${root}/public`)]).toEqual([]);
  for (const { id } of activeSong.stems) {
    for (const ext of ['m4a', 'ogg'])
      expect(existsSync(`${root}/public/music/${activeSongName}/${id}.${ext}`)).toBe(true);
  }
});

test('Bonus switches speed immediately under the shield and restores the current drums on exit', async () => {
  const { music, context } = await started();
  const mix = { intensity: 0.5, bonus: true, immortal: true, muffle: 0 };
  context.currentTime = 11;
  music.update(mix);
  for (const source of context.sources) {
    expect(source.playbackRate.setValueAtTime).toHaveBeenLastCalledWith(1.5, 11);
  }
  expect(context.gains[2]!.gain.target).toBe(0);
  expect(context.gains[3]!.gain.target).toBe(0);
  context.currentTime = 11.1;
  music.update({ ...mix, immortal: false });
  expect(context.gains[3]!.gain.target).toBe(0.75);
  context.currentTime = 11.2;
  music.update({ ...mix, bonus: false, immortal: false });
  for (const source of context.sources) {
    expect(source.playbackRate.setValueAtTime.mock.calls).toEqual([[1.5, 11], [1, 11.2]]);
  }
  expect(context.gains[2]!.gain.target).toBe(0.5);
  expect(context.gains[3]!.gain.target).toBe(0);
});
