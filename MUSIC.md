# Music: adaptive background music

The game's background music. Each song is a loop of **stems** (drums, bass, lead and so on) that
share one clock, key and tempo, so the game can fade stems in and out with the action (vertical
layering) and they always stay in time. The game plays `neon-chainsaw` (see In the game); a song is
worked out with the user in the widget first.

**Every song is made in REAPER, through the `reaper` MCP server**, and played from rendered stem
files. There was an earlier route that synthesized songs live as Web Audio code; it was replaced on
2026-12-03 (the last version is `src/music/songs/brazilian-phonk.js` at commit `7763a10`). Don't
bring it back.

Agents can't hear the music. The user listens and reports problems in words ("bar 7 clashes", "the
cowbell is too shrill"); an agent changes the REAPER project, renders it and shows the widget again.
The bar number and chord on the widget are there so the user can point at a spot. Between the
user's reports, measure instead of guessing (see Checking a render).

## The REAPER MCP server

The `reaper` MCP server (xDarkzx/Reaper-MCP: REAPER tracks, MIDI, FX, routing, rendering,
analysis, and `script_run` for any ReaScript) drives a real REAPER. It is set up on the user's
machine, outside the repo, and runs **headless** on a virtual X display; calling the tools is
enough. There is no audio device, so REAPER can't play, only render.

- Use only the MCP tools. Don't start REAPER yourself.
- If the `reaper` tools are missing, tell the user; don't fall back to writing music as code.
- **Nobody can answer a REAPER dialog.** A modal prompt freezes the bridge and every tool call
  times out. Known triggers: `project_new` or `project_open` with unsaved changes ("save
  changes?"), and rendering over an existing file. Save before switching projects, open projects
  from a script with `reaper.Main_openProject("noprompt:<path>")`, and render with
  `reaper/scripts/render-stems.lua`, which deletes the old files first.
- There is no `fx_add`: `setup_fx_chain` adds plugins, even a single one.
- Bulk work (building a project, many notes, many params) goes faster as a ReaScript: write a
  `.lua` file under `~/.config/REAPER/Scripts/agent/` (scratch, outside the repo) and run it with
  `script_run("agent/<file>.lua")`. A script reports back with
  `reaper.SetExtState("reaper_mcp_script_result", "last_result", <string>, false)`.

### Instruments and effects

- **Surge XT** (VST3), a full synth with hundreds of factory patches in
  `~/.local/share/surge-xt/patches_factory/`. Its patches aren't exposed as REAPER presets: save
  the project, run `bun scripts/reaper-surge-patch.ts <project.RPP> <track name> <patch>` (e.g.
  `patches_factory/Pads/Sawteeth.fxp`), then reopen the project with `noprompt:`. Surge has six
  outputs: on a REAPER track with more than two channels, unmap outputs 3-6 (`TrackFX_SetPinMappings`) or
  they overwrite channels 3/4.
- **StickArcade JSFX** in `reaper/jsfx/`, linked into REAPER as `JS:stickarcade/<file>.jsfx`:
  `sa808-kit` (808 drums by MIDI note: 36 kick, 38 snare, 39 clap, 42/46 hats, 43/47 toms, 70
  shaker), `sa808-cowbell` (pitched 808 cowbell), `sa808-bass` (distorted 808), `sa-siren` (rising
  siren; the rise is the velocity minus 100, in semitones) and `sa-duck` (sidechain pump on
  channels 3/4). Each file's header documents its controls.
- REAPER's stock plugins: ReaEQ, ReaComp, ReaVerbate, ReaDelay, and the JS effects (`JS:delay/delay`,
  `JS:filters/resonantlowpass`, `JS:loser/MGA_JSLimiter` and more).
- My own instruments (JSFX) consume the MIDI they play. A MIDI send from such a REAPER track must be pre-FX
  (`I_SENDMODE` 1) to carry anything.

## Making or changing a song (for agents)

1. Open the song's project, `reaper/music/<song>/<song>.RPP`, from a script with `noprompt:`.
2. Change it through the MCP tools. Save it back (`project_save`).
3. Render it: `script_run("stickarcade/render-stems.lua")`. It renders the region named `loop` to
   `.cache/music/<song>/`: `mix.wav` and one WAV per top-level REAPER track (a folder track renders
   with its children; a REAPER track that doesn't send to the master is a helper and is skipped). A
   muted top-level REAPER track is a state stem: it is left out of `mix.wav` and rendered as a stem.
4. Check the render (next section).
5. Encode the stems for the game: `bun run music:stems <song>` (writes Safari-compatible
   `<stem>.m4a` AAC-LC — ~96 kbps stereo, ~64 kbps mono — plus `<stem>.ogg` Vorbis fallback, and
   checks the codec, channels and loop length (within 1 ms). The active game song goes in
   `public/music/<song>/` and preview-only songs write to `reaper/music/<song>/stems/`).
6. **Show it to the user, without being asked:** build the widget and show it inline in the
   thread (below). Do this after every change the user should hear.

A new song: make `reaper/music/<song>/<song>.RPP` with one top-level REAPER track (or folder) per
stem,
named as the stem ids, and a `loop` region. Write the score for one loop more than the region: the
region starts on the second pass, so delay and reverb tails from the loop's end already sound at
its start and the rendered loop joins without a gap. Add `src/music/songs/<song>.js`.

A state stem (a variant or an overlay, see Songs) is one more top-level REAPER track or folder, named
as its stem id and **muted** in the saved project, so the project and `mix.wav` are the plain song.
Start it as a duplicate of the stem it is closest to (the pump sends come along), then change the
copy. `drums-bonus` and `halo` in `neon-chainsaw` were made this way.

## Checking a render

The `analyze_*` MCP tools work on a WAV: `analyze_loudness`, `analyze_frequency_spectrum`,
`analyze_stereo_field`, `analyze_clipping`. Use them on `mix.wav` and on single stems. Targets so
far:

- The full mix at about -14 LUFS integrated, peaks below -1 dBFS, no clipping.
- Each stem checked for level against the others (render single REAPER tracks to compare the parts
  of a folder), and for its frequency balance (a pad shouldn't fill the sub band, a bass shouldn't have
  much above 2 kHz).
- Effects that should be audible measured where possible: the sidechain pump on the brazilian-phonk
  pad dips it about 5 dB in the 40 ms after each kick.

## Showing a song to the user

In a T3 Code thread, show the music widget inline, without being asked, after every change the user
should hear:

```sh
bun run music:widget <song>      # e.g. brazilian-phonk; writes .cache/music/<song>.html
```

Pass that file's path to T3's `html_preview`, then to `html_render` with the `contentHeight` the
preview returned. The widget plays the stems in sync, looping, with a fader and a level meter per
stem, a game intensity slider and a checkbox per power-up state (bonus, immortal) that set the stem
levels the way the game would, and volume. Clicking a stem's name solos it; clicking it again
brings the others back.

- The page is `src/music/widget.html`; `scripts/music-widget.ts` puts the song's code (in place of
  `__SONG__`), its stems (base64 `.m4a` and/or `.ogg` from `public/music/<song>/` or
  `reaper/music/<song>/stems/`) and the game's mixing code (`src/music/levels.ts`, in place of
  `__LEVELS__`) into it, so the widget mixes as the game does.
- It is a snapshot: render, encode, build and show it again after the song changes.
- Show this widget, not a page written from scratch.

## Songs

A song is a REAPER project plus a small JavaScript file in `src/music/songs/` that describes it to
the widget and the game. It runs in its own scope and ends by defining `const song`:

| Field | What it is |
| --- | --- |
| `title`, `subtitle` | Shown at the top of the widget. |
| `stepsPerBar`, `bars`, `bpm` | The loop's grid and tempo; the loop is `bars * 4` beats long. |
| `chords` | `chords[bar]`, shown next to the bar number. |
| `stems` | `[{ id, label, hint, mono? }]`, in display order. `id` names the top-level REAPER track and its encoded files (`<id>.m4a` and `<id>.ogg` in `public/music/<song>/` for the active song or `reaper/music/<song>/stems/` for preview-only songs). `mono: true` downmixes centered/bass stems with unity-gain `0.5*(L+R)` into 1 channel. A state stem also has `state` (see below). |
| `intensity` | `{ value, levels(i), label(i) }`: game intensity 0..1 to a level per stem id. It covers the stems without a `state`. |
| `immortal` | `{ highpass, mute }`, optional: while the player is immortal, the `mute` stems fall silent and the other stems without a `state` lose everything below `highpass` (Hz). |
| `bonus` | `{ intensity, rate }`, optional: while the bonus power-up runs, the song plays at `intensity` at least and `rate` times as fast, which also raises its pitch (`2 ** (1 / 12)` is a semitone). |

A **state stem** is silent until the game is in its `state`, `'bonus'` or `'immortal'`:

- A **variant** has `replaces: '<stem id>'`: while its state is on it plays in place of that stem,
  at that stem's level (silent if that stem is muted). `drums-bonus` replaces `drums` while the
  bonus power-up runs.
- An **overlay** replaces nothing: it plays on top at `level` (default 1) and skips the immortal
  high-pass. `halo` plays while the player is immortal.

`stemLevels(song, intensity, states)` in `src/music/levels.ts` turns all of this into one level per
stem, and `songRate(song, states)` gives the rate; the game and the widget both call them. A state
has to be heard at once at any intensity: a variant that only plays a different pattern at the same
level is not enough (the first `drums-bonus` alone "barely changed the music"). Mute whole stems,
move the whole song, or add a stem in a register of its own.

| Song | Status |
| --- | --- |
| `brazilian-phonk` | Rebuilt in REAPER from the first draft's score on 2026-12-03; under review with the user. |
| `neon-chainsaw` | Hotline Miami × metal (E minor, 16 bars, 136 BPM). The game's song, with the state stems `drums-bonus` and `halo`. |

## In the game

The game plays one song, named in `src/game/music-song.ts`. Two pieces do it, and both only read
the `Game` state: the engine is not changed for music.

- **The player**, `GameMusic` (`src/game/music.ts`): every stem starts at the same instant and
  loops for good. Nothing restarts between screens; a change is a gain or a filter moving on the
  running loop. It shares the sound effects' audio context and output (`GameAudio`), so the sound
  button mutes both, and a hidden tab is silent. Muting or hiding fades the output over 12 ms
  and ends active effects before suspension. The pause button keeps its own cue.
  The stems load in the background (preferring `.m4a` AAC for Safari/iOS compatibility and smaller
  downloads, with `.ogg` Vorbis fallback for non-AAC browsers) and the music fades
  in when they are decoded. If one stem fails to load or decode in every available format, there is
  no music.
- **The music director**, `MusicDirector` (`src/game/music-director.ts`): each frame it turns the
  `Game` state into a `MusicMix`: an intensity, the two states and a muffle amount.

**Intensity** is a milestone plus heat:

| Moment | Intensity |
| --- | --- |
| Menu, the movement tutorial, and a run until the first step | 0 |
| The player kills the third Bean with a punch or a kick, or makes the first combo kill (a punch or kick kill at x2 or more), whichever comes first | 0.30 |
| … the first sheep | 0.45 |
| … the first octopus | 0.62 |
| … the first Skeleton | 0.80 |
| 150 kills | 0.92 |

The number of Beans is `BEAN_KILLS`. A
milestone counts only the player's own punch or kick. A kill by a sheepball, a crate or the saw
wheel is no milestone (they still count towards the 150). The director sees the player's kills by
wrapping `Game.hit`, the step where a punch or kick lands, the same way `latchBeanMeleeDeaths`
does: it calls the engine's own `hit` and only looks at which enemies died in it. Projectiles kill
in the collision step, outside `hit`.

- A milestone only rises during a run. A rise starts on the next bar line
  and takes five seconds. A new milestone starts from the current intensity. The widget starts
  the same ramp when you move the slider during playback, without waiting for the bar.
- **Heat** follows the combo multiplier: a full streak (combo 5) adds up to 0.15, rising in about a
  second and cooling over several. It is there only while playing.
- The high scores play the milestone the run reached, without the heat. Back at the menu the
  intensity falls to 0 over five seconds. The high scores opened from the menu play at 0.

**States:**

- **Immortal** (`shield > 0`, "weightless"): a breakdown. The song's `immortal.mute` stems fall
  silent (in `neon-chainsaw`, the drums and guitars), a high-pass cuts the low end from the
  rest, and the overlay stems come in. In Neon Chainsaw the choir sustains each chord while
  the high synth echoes the lead, even before the lead itself enters. Both edges follow the flash
  immediately, with a 5 ms time constant to avoid clicks. The returning drums and low end tell
  the player they can be hurt again.
- **Bonus** (`bonus > 0`, "overdrive"): the song plays at `bonus.intensity` at least (in
  `neon-chainsaw` 0.35, enough for bass and drums). The bonus drums keep the backbeat and add gallops under
  the current guitar and lead parts. All stems jump up a whole tone together, taking
  Neon Chainsaw from 136 to about 153 BPM without restarting the phrase. The lift remains
  audible under the shield, even though it mutes both drum tracks.
  On pickup and expiry the speed, drums and intensity floor switch immediately, with the
  same 5 ms anti-click smoothing on gains as Immortal.
  `SongClock` keeps the bar count right through the change of rate.
- **Muffle**: a low-pass closes over the first 1.5 s of the death animation and stays closed until
  the high scores; a pause closes it partly.

The numbers are constants at the top of the two files (`MILESTONES`, `BEAN_KILLS`, `HEAT_RANGE`, `MUSIC_LEVEL` and
so on). The player's filters are playback effects on rendered stems; anything with notes in it is
made in REAPER.
