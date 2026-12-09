# Brag plan: StickArcade 3D, the project

Second cut, after the user's notes on the 60-second version: longer gameplay, a part for Nano
Banana's concept art, the rig caption corrected, the T3 Code scene rebuilt around the animation
preview, and the numbers counted again.

## Answers

- **What is it?** A stick-figure arcade brawler with 3D graphics, built by a swarm of AI agents that
  one person directed.
- **Who is it for?** Developers and engineering leads on LinkedIn who wonder what agent swarms can
  really build.
- **What sets it apart?** The agents did not only write code. An image model painted the look, the
  agents built the 3D models in a headless Blender over MCP, rigged 400 animation frames and composed
  the music in REAPER. Every step was previewed inside the T3 Code thread.
- **Most impressive claim:** 170 agents, 135 commits, 4 work days, 1 human.
- **Visual hook:** real gameplay of the toy-like 3D cast, under the line "I asked an agent swarm to
  make me a game."
- **Real things to show:** gameplay, the thread list (real titles), the concept renders, the stage's
  layers, Blender's own window, the sprite → rig → 3D pipeline, the repo's inline previews.
- **Tone:** `default` (punchy, playful, clean), with the game's own metal-synth song.
- **Share caption:** "I asked an agent swarm to make me a game."

Not said anywhere in the video: that an earlier version of the game exists.

## Facts on screen, and where each comes from

| Claim | Source |
| --- | --- |
| 170 agents | T3 Code thread list of this project on 2026-12-09: 156 threads (125 of them subagents), plus a tenth for the work still going on, rounded |
| 135 commits | `git rev-list --count origin/master` on 2026-12-09: 122, plus a tenth, rounded |
| 4 work days | Hands-on hours over eight. See "The days" below |
| Claude orchestrates, Gemini builds, GPT reviews | Thread models: 13 Fable and 30 Opus (30 of the 31 top-level threads are Claude), 69 Gemini 4 Neon, 40 GPT Sol, 4 Haiku |
| 105 concept renders, by Nano Banana | `concept-art/renders/` (105 `.webp` files), `concept-art/README.md` |
| The stage is the concept frame, cut into 8 parallax layers | `STAGE.md`, `src/game/stage.ts` (sky, cypresses, windmill, hedge, barn, trees, bushes, ground) |
| 10 models, built in Blender over MCP | `blender/models/`, `MODELS.md` |
| 400 frames, rigged by agents from 2D sprites | `README.md`, `RIGGING.md` |
| Music composed in REAPER by agents, follows the run | `MUSIC.md` |
| Previews inside the thread | `scripts/{viewer,anim,stage,music}-widget.ts` |

### The days

The first cut said "11 days": the calendar span of the commits. A viewer reads that as full days of
work, so the number is now working days of the user's own time.

- The user's prompts in the session logs of this project: 209, on eight days.
- Time between prompts counts as work when the gap is under an hour (the user is watching a preview
  or waiting for a round of subagents): 26.9 hours. With a 45-minute limit it is 22.4 hours.
- 2026-11-29 has commits made by hand over an afternoon and no session log: about 2 to 5 hours more.
- Total: about 25 to 32 hours, which is 3 to 4 days of 8 hours. The video says 4.

This is an estimate from timestamps, not a time sheet.

## Identity

- Type: Fredoka Bold (the game's own font) for display, a mono for agent and tool text.
- Colour: the stage's palette (sky blue, grass green, barn red, cream) and the logo's red on a near
  black for the tool scenes.
- Logo: `public/assets/logo.webp`.

## Sound

The game's own song, Neon Chainsaw (E minor, 136 BPM, 16-bar loop of stems), rearranged from its
stems for 50 bars (200 beats, 88.2 s). The game's own sound effects sit under it, placed on the ticks
where the recorded gameplay fires them, and on cuts.

One beat = 0.441 s = 13.2 frames at 30 fps. Every cut is on a beat. A chapter card starts on the
third beat of a bar and lasts six beats, as a breakdown of the song; the scene after it lands on a
bar line.

## Storyboard (1920×1080, 30 fps, 88.2 s, 2647 frames)

| Beats | Time | Scene | What is on screen |
| --- | --- | --- | --- |
| 0–8 | 0.0–3.5 | Hook | Full-bleed gameplay. "I asked an agent swarm to make me a game." word by word on the beat |
| 8–30 | 3.5–13.2 | The game | The logo slams in and leaves. Three stretches of play with the HUD: 3.5 s, 3.5 s, 2.6 s. No caption |
| 30–36 | 13.2–15.9 | Chapter | "PART 1: THE SWARM" |
| 36–50 | 15.9–22.1 | Swarm | One prompt fans out into 24 thread tiles with real titles. "Claude orchestrates. Gemini builds. GPT reviews." |
| 50–56 | 22.1–24.7 | Chapter | The diorama. "PART 2: CONCEPT ART, painted by Nano Banana" |
| 56–64 | 24.7–28.2 | Concept wall | Twelve of the real renders. "First, the look: 105 concept renders." |
| 64–74 | 28.2–32.6 | Stage | The concept frame, then the game's eight layers pulled apart in depth, back together, and gameplay on that stage. "A painted stage" |
| 74–80 | 32.6–35.3 | Chapter | "PART 3: 3D MODELS, built by agents, in Blender" |
| 80–92 | 35.3–40.6 | Blender | Blender's real window, the Skeleton in wireframe, solid, material. "No hands on Blender. Agents drive it over MCP." |
| 92–102 | 40.6–45.0 | Line-up | The 10 models turning. "10 models, from hero to pick-ups." |
| 102–108 | 45.0–47.6 | Chapter | "PART 4: ANIMATION, rigged by agents, from 2D sprites" |
| 108–122 | 47.6–53.8 | Rig | 2D sprite → rig pose → 3D model (the stickman's kick, the Skeleton's attack), then the real rig review page. "400 frames, matched to the 2D original." |
| 122–128 | 53.8–56.5 | Chapter | "PART 5: T3 CODE, the only creative tool you need" (with T3 Code logo top-right) |
| 128–144 | 56.5–63.5 | T3 Code | A thread: "show me the skeleton", and the repo's real animation preview opens inside it. A cursor turns the model, plays the run, puts the 2D sprite beside it, plays the attack. "Ask for a skeleton, inspect it right in chat." |
| 144–152 | 63.5–67.1 | Previews | Six cards, one a beat: concept art, 3D models, animation, stage, lighting, music. "One workspace for the whole game." |
| 152–162 | 67.1–71.5 | Feature | Gameplay with the Skeleton. "A light system" |
| 162–170 | 71.5–75.0 | Feature | Gameplay with a loupe on the stickman's head. "A face with a temper" |
| 170–180 | 75.0–79.4 | Feature | Illustration for a bar, then gameplay in the bonus state with the stems' meters. "Music that follows the fight" |
| 180–188 | 79.4–82.9 | Numbers | "170 agents. 135 commits. 4 work days. 1 human.", one per beat, over dimmed gameplay |
| 188–200 | 82.9–88.2 | Outro | Logo, "Play it in your browser", `miklosme.github.io/stickarcade`, the tools: T3 Code, Claude, Gemini, GPT, Nano Banana, Blender MCP, REAPER MCP |

Gameplay on screen: about 26 of the 88 seconds at full brightness (23 of 60 in the first cut), and 3.5 s more behind the numbers.
One run of the game (seed 52, played by a bot) gives every clip: ticks 2860 (hook), 1447, 815 and
3125 (the game, HUD on), 1320 (stage), 3600 (light), 3500 (face), 1605 (music) and 4290 (numbers).
The captioned clips are recorded without the HUD.

What is staged: the T3 Code window around the preview (the preview itself is the repo's, with a
shorter stage and a dark theme set by hand), the cursor, and the six preview cards, which are stills
of the real previews in frames drawn for the video. The "Lighting" card is a frame of the game.

## Who makes what

Gemini 4 Neon subagents captured the material of the first cut, each in its own folder of `work/`:

- `gameplay/`: a recorder that plays the game with a bot and photographs every tick.
- `blender/`: Blender's own window with each model, and turntables of the 10 models.
- `rig/`: 2D sprite, rig pose and 3D pose of the same animation frames.
- `art/`: the chapter illustrations, from Nano Banana.

The main agent writes the soundtrack (`audio/`), the composition and the render (`comp/`), and
captures the previews (`widgets/`). The second cut needed no new subagent: its new material is the
repo's own concept renders, stage layers and previews.
