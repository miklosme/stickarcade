# Music: adaptive background music

The game's background music, written as code. Each track is a loop of **stems** (drums, bass, lead
and so on) that share one clock, key and tempo, so the game can fade stems in and out with the action
(vertical layering) and they always stay in time. Nothing here is wired into the game yet; tracks are
worked out with the user in the widget first.

Agents can't hear the music. The user listens and reports problems in words ("bar 7 clashes", "the
cowbell is too shrill"); an agent changes the track's code and shows the widget again. The bar number
and chord on the widget are there so the user can point at a spot.

## Showing a track to the user

In a T3 Code thread, show the music widget inline, without being asked, after every change the user
should hear:

```sh
bun run music:widget <track>     # e.g. brazilian-phonk; writes .cache/music/<track>.html
```

Pass that file's path to T3's `html_preview`, then to `html_render` with the `contentHeight` the
preview returned. The widget plays the loop with a fader and a level meter per stem, a game
intensity slider that sets the stem levels the way the game would, the track's own controls, tempo
and volume. Clicking a stem's name solos it; clicking it again brings the others back.

- The page is `src/music/widget.html`; `scripts/music-widget.ts` puts the track's code into it.
- It is a snapshot: build and render it again after the track changes.
- Show this widget, not a page written from scratch.

## Tracks

A track is one plain JavaScript file in `src/music/tracks/`, synthesized live with the Web Audio
API; no audio files. It runs in its own scope and ends by defining `const track`, which the widget
reads:

| Field | What it is |
| --- | --- |
| `title`, `subtitle` | Shown at the top of the widget. |
| `stepsPerBar`, `bars`, `chords` | The loop's grid; `chords[bar]` is shown next to the bar number. |
| `tempo` | `{ min, max, value }` in BPM. |
| `stems` | `[{ id, label, hint }]`, in display order. |
| `intensity` | `{ value, levels(i), label(i) }`: game intensity 0..1 to a level per stem id. |
| `controls` | `[{ id, label, value, hint, describe(v), apply(g, v, glide) }]`: track-specific sliders, 0..1. |
| `buildGraph(ctx)` | Builds the audio graph on an `AudioContext` or `OfflineAudioContext`. Returns `g` with `g.out` (the output gain) and `g.stems[id]` (one gain per stem, which the widget's faders drive). |
| `scheduleStep(g, n, t, sd, levels)` | Plays step `n` (0 to `stepsPerBar * bars - 1`) at time `t`; `sd` is the step length in seconds, `levels` each stem's audible level. |

| Track | Status |
| --- | --- |
| `brazilian-phonk` | First draft, under review with the user. |
