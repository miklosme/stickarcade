# StickArcade 3D

This repo is the **3D graphics version** of
[`miklosme/stickarcade-legacy`](https://github.com/miklosme/stickarcade-legacy), the faithful browser port of a
2009 GameMaker arcade game. It started as a copy of that port. The goal is the same 2D game, with
3D models in place of the character and prop sprites, in front of a repainted 2D stage.

"Faithful" means the gameplay: it stays exactly as in the original. Everything else is open to
improvement, such as the graphics and the music.

## Gameplay is frozen

The game is balanced around its original numbers, so its rules never change. `src/game/engine.ts`
keeps them exactly: coordinates, collision masks, hitboxes, hit frames, timers, animation speeds and
frame counts. `PORTING.md` lists each number and its source in the original. It started identical
to the 2D port's; the only changes since are port bugs fixed, with the user's approval, to match the
original more closely (`PORTING.md`, "Fixed port bugs").

Graphics work is rendering only: it reads the `Game` state the engine produces and draws it. Actors
whose sprite is covered by a pose solver registered in `src/anim/index.ts` (the five rigged
characters and the crate) or a rigid prop registered in `src/game/cast-props.ts` (the four
power-ups: hp, shield, bonus, and the saw wheel) are drawn as lit 3D models by `CastRenderer`
(`src/game/cast.ts`, interleaved by depth inside `GameRenderer` in `src/game/render.ts`), with soft
contact shadows under grounded objects (`src/game/shadow.ts`). Sprites not in the registry stay on
`drawActor` (the Three.js sprite batch, which draws new-style 2D art from `src/game/art.json` when
available, and falls back to the Original's sprites when `GameRenderer.sprites = true`). The UI
batch draws remade 2D UI sprites from `src/game/ui.json` (built from `concept-art/renders/08-ui/`
by `bun run ui:build`) when `GameRenderer.sprites = false`, and falls back to the Original's UI
sprites when `GameRenderer.sprites = true`. The stage is already repainted: `drawWorld` and
`drawGround` draw its painted layers. When a graphics change seems to need a gameplay change, stop
and ask the user.

## Scope

- **3D, driven by rigs:** stickman (player), Skeleton, octopus, sheep, bean, and the falling and
  rolling crates.
- **3D, rigid props (no rigs):** the pick-ups (hp, shield, bonus) and the saw wheel, built in
  Blender and drawn by `CastRenderer` with deterministic render-only orientation (`src/game/cast-props.ts`).
- **The stickman's face:** his expressions, his blink and his gaze at the enemies, picked from
  the `Game` state and shown by moving the eye parts of his model (`src/game/face.ts`,
  `src/game/cast-face.ts`, `RENDERING.md`). It is rendering only.
- **Procedural stylized particles:** smoke (`s_smoke`, `s_smoke_bordered` — crate breaks and the
  rolling saw wheel's trail), drawn as deterministic cartoon puff clusters by `SmokeRenderer`
  (`src/game/smoke.ts`, `RENDERING.md`), and the Bean's ground splash (`s_bean_mud`), drawn as a
  deterministic grass-masked liquid ink splash by `MudSplashRenderer` (`src/game/mud.ts`,
  `RENDERING.md`).
- **The light system:** the sun's flare and light shafts, which the Stage's layers hide; the
  trees' shade on the grass and on the Cast; the shine that moves over metal; the sun's light on
  the edges of the windmill wheel and the planks, from normal maps; and the light of the pick-ups
  and the shield on what is near them (`src/game/light.ts`, `src/game/light-render.ts`,
  `RENDERING.md`). It is rendering only and reads the `Game` state.
- **2D for now, as new-style sprites:** the pick-up glow (`s_powerup_glow`) and the remaining 2D
  effects (planks and swing trail), drawn at 4× in the Cast's look (`ART.md`). The first plan had
  the planks as 3D objects without rigs; they are not modelled.
- **2D, repainted:** the stage (sky, sun, cypresses, windmill, hedge, barn, trees, bushes, ground),
  as painted parallax layers taken from the concept art. Also the logo of the title screen: one
  picture, cut out of the concept the user chose (`bun run logo:build`; the header of
  `scripts/logo-build.ts` has the steps).
- **2D, remade UI:** the 44 drawn UI sprites (59 frames: menu and pause buttons, X share button,
  sound toggle on/off button, fullscreen toggle button, pause icon, skull lives, HUD shield and bonus icons, BONUS pop-up,
  score signboard, monster counter splat, tutorial line, score digits `s_font_score`, floating text
  banners, tutorial gesture hands, the touch Thumbstick (`s_stick_{base,knob}`, `s_hand_hold`,
  `s_text_slide_hold`, `s_text_hold_thumb`), keyboard tutorial keycaps + banners, wooden scoreboard panel
  `s_scoreboard_panel` and big-score badge `s_scoreboard_badge`, and the in-game prompt board,
  buttons and lettering), rendered by the image model in the wood-graffiti logo's look
  (`bun run ui:art`) and packed at 2× game size on the exact Original sizes and origins, alongside
  the remade 2× smooth high-score bitmap fonts (`font_highscore`, `font_bigscore`,
  `scripts/ui-fonts.ts`) (`bun run ui:build`, `ART.md`; `s_button_sound`, `s_button_fullscreen`, `s_key_{left,right,s,d}`,
  `s_text_{move_keys,punch_key,kick_key}`, `s_stick_{base,knob}`, `s_hand_hold`, `s_text_slide_hold`,
  `s_text_hold_thumb`, `s_scoreboard_panel`, `s_scoreboard_badge`,
  `s_prompt_panel`, `s_button_{leave,ok,cancel}` and `s_text_{leave_title,leave_body,your_name}`
  are custom UI sprites not in `original.json`).
- **Outside the game, the Share:** the X button's post links to one of four Share pages
  (`public/s/<n>/`), each with a Share illustration as its link card (`public/share/<n>.jpg`).
  `src/share.ts` holds the published address and the post's text; `bun run share:build` writes the
  pages and cards from `concept-art/renders/09-share/`. The game is published by the
  manually-started `Deploy to GitHub Pages` action.
- **Outside the game, the analytics:** PostHog, cookieless, in the published build only
  (`src/analytics.ts`). Its events are read from the `Game` state (`src/game/run-events.ts`) and
  from the UI buttons; it changes no gameplay. The deploy passes the project token from the
  repository variable `POSTHOG_PROJECT_TOKEN`; the Share pages add `utm_*` parameters to the game's
  address, so a visit shows which post brought it.
- **Outside the game, the Global board:** the top 10 of all players, merged into the score
  screen's Scoreboard with the player's Local board (`src/game/scores.ts`, `src/global-scores.ts`).
  There is no backend: a confirmed name reaches PostHog as `score_submitted`, the user approves the
  board in a thread, and `bun run scoreboard:publish` writes it to a Gist that the game fetches.
  The Local board stays the engine's, as in the original. `SCOREBOARD.md` has the review.
- **Stays 2D, as in the original:** the single-colour alpha-gradient overlays (`s_pause_fade`,
  `s_tutorial_fade`, `s_glow_immortal`, `s_hero_highlight`), and unused sprites.

## Order of work

Agents produce unfaithful 3D animation when they work straight from 2D art, so every animation goes
through a rig that the user validates first.

1. **Rigs.** Each animated sprite gets a rig: one pose per original frame, stored in
   `src/rig/`.
2. **Review.** The user checks the poses in the rig review page (`bun run rig`), then reports
   problems in words. An agent applies them to the pose JSON. The review page is read-only by the
   user's choice; fixes go into the data.
3. **3D models and rendering.** This starts when the user says the rigs are approved.

The current phase is in the Status section of `RIGGING.md`.

## Decisions already made

- **The stage is 2D, not 3D** (the user's decision, 2026-12-07). The game's camera is orthographic
  and only scrolls sideways, so a 3D stage shows nothing a painted layer does not, and the target
  look is a painting. Its layers are cut out of the concept frame with the image model
  (`bun run stage:art`, `bun run stage:build`). Don't model a piece of the stage in Blender. A
  shadow that one piece casts on another, such as the wheel's on the tower, is drawn by the
  renderer from the casting piece's silhouette; it is no reason for a 3D piece. After a
  stage change, show the user the stage preview inline in the thread without being asked
  (`bun run stage:widget`, then `html_preview` and `html_render`). `STAGE.md` has the steps.
- **3D models are made in Blender, through the `blender` MCP server**, which runs headless. After a
  model change, show the user the model preview inline in the thread without being asked
  (`bun run viewer:widget <model>`, then `html_preview` and `html_render`). `MODELS.md` has the steps.
  There is no code-model route any more; don't write models as Three.js code.
- **An animation is shown in the animation preview.** When the user asks to see or preview an
  animation, show the preview inline in the thread (`bun run anim:widget <model>`, then `html_preview`
  and `html_render`). It plays the 3D animation and can switch to the 2D sprite for comparison.
  `ANIMATION.md` has the steps.
- **Music is made in REAPER, through the `reaper` MCP server**, which runs headless, and played
  from rendered stems. There is no code-synthesis route any more; don't write music as Web Audio
  code. When the user wants to work on the music, show the music preview inline in the thread
  (`bun run music:widget <song>`, then `html_preview` and `html_render`) after every change they
  should hear. `MUSIC.md` has the steps.
- **One pose per original frame.** The 3D model plays the reviewed poses frame for frame, so hit
  frames stay on their original frame numbers. The Stickman and living Skeleton step on whole frames.
  Selected Cast animations blend between poses at render time (`src/game/motion.ts`), and the
  Skeleton's death scatters its parts from the opening pose (`ANIMATION.md`, `RENDERING.md`).
- **Facing left is a mirror image** of the model, the same as the sprite flip (`image_xscale = -1`).
  The Skeleton's sword switches hands; silhouettes and hitboxes keep matching.
- **The look is defined in `DESIGN.md`:** the polished look of a top-earning stylized 3D mobile
  game, with a clean toy-like cast in front of a matching stylized 3D-rendered 2D stage (like the
  barn, windmill tower, and ground). Read it before making or changing anything that is seen. The
  concept art it is drawn from is in `concept-art/`.

## Image models

Concept art and character sheets are rendered through the Vercel `ai` CLI and AI Gateway
(`concept-art/README.md` has the commands).

- **Use a Google image model first.** The default is `google/gemini-nano-banana-2.1`. The project
  has GCP credits, and AI Gateway's bring-your-own-key feature bills Google inference to them.
- **Fall back to an OpenAI image model only when the Google models cannot do the job**, and only
  for the step that needs it. Say so in the job file. Example: the pose steps in
  `concept-art/prompts/jobs-charsheets.ts`, where the Google models kept bending the T-pose.

## Where to read more

- `GLOSSARY.md`: the project's words. Use them when naming things or talking to the user. Feel free to point out when the user uses an incorrect term. When a term is resolved, update `GLOSSARY.md` right there. Don't batch these up: capture them as they happen.
- `DESIGN.md`: read it before making or changing a model, a texture, a light, an effect or a piece
  of the stage, and before judging how one looks. It holds the art direction: the target look, shape, line, colour
  (with the stage's palette), light, surface, depth, and a description of each piece of the stage.
- `RIGGING.md`: read it before touching `src/rig/`, fixing a pose from review feedback, or rigging a
  sprite. It holds the data format, the tools and the conventions.
- `PORTING.md`: read it before touching `src/game/`, or when you need an original value or its GML
  source path.
- `MUSIC.md`: read it before touching `src/music/`, `src/game/music.ts`,
  `src/game/music-director.ts` or `reaper/`, making or changing a song, or showing music to the
  user. It holds the REAPER workflow, the song format, how the game plays a song (intensity
  milestones, combo heat, the immortal and bonus states) and the widget that plays a song inline in
  a T3 Code thread.
- `STAGE.md`: read it before touching `stage/`, `public/assets/stage/` or `src/game/stage.ts`,
  changing a piece of the stage, or showing the stage to the user. It holds the layers, the
  pipeline from the concept frame to the game, the widget that shows the stage inline in a T3 Code
  thread, and `bun run stage:render`, which renders the stage to a PNG the size of the concept frame.
- `ART.md`: read it before touching `art/`, `scripts/art-build.ts`, `scripts/art-pickups.ts`,
  `scripts/art-particles.ts`, `src/game/art.json`, `concept-art/prompts/jobs-ui.ts`,
  `scripts/ui-art.ts`, `scripts/ui-build.ts` or `src/game/ui.json`, or adding new-style 2D sprite
  art (pick-ups, particles, effects, UI). It holds the 4× source layout, the generators, the atlas
  packers (`bun run art:build`, `bun run ui:build`) and how `Batch` draws the packed pages.
- `RENDERING.md`: read it before touching `src/game/render.ts`, `src/game/cast.ts`,
  `src/game/cast-load.ts`, `src/game/cast-crate.ts`, `src/game/cast-props.ts`,
  `src/game/cast-bean-ink.ts`, `src/game/cast-contour.ts`, `src/game/cast-aura.ts`, `src/game/cast-face.ts`,
  `src/game/face.ts`, `src/game/light.ts`,
  `src/game/light-render.ts`, `src/game/shadow.ts`, `src/game/mud.ts`,
  `src/game/smoke.ts`, `src/shot.ts` or `scripts/game-shot.ts`. It holds the 3D Cast layer
  (interleaving, lights, stage environment, per-material rim, the silhouette contour, the shield
  state and the Stickman's auras), the stickman's face (expressions, gaze, blink), the rigid props, the crate's wood
  shader and its variants, the bean's ink death, contact shadows, the Bean's grass-masked ground
  splash, the smoke particle system, the light system, and `bun run game:shot`.
- `MODELS.md`: read it before touching `src/viewer/` or `blender/`, making or changing a 3D model,
  or showing a model to the user. It holds the build conventions, textures (`bun run texture`), the
  viewer (`bun run viewer`) and the widget that shows a model inline in a T3 Code thread.
- `ANIMATION.md`: read it before touching `src/anim/`, giving a model a pose solver, changing how a
  model is posed from its rig, or showing an animation to the user. It holds the solver's rules, the
  animation controls of the viewer and the widget that plays an animation inline in a T3 Code thread.
- `SCOREBOARD.md`: read it before touching `src/game/scores.ts`, `src/global-scores.ts` or
  `scripts/scoreboard-publish.ts`, and when the user asks to review or update the Global board.
  It holds the review queries, the cheat checks and the publish step.
- `PERFORMANCE.md`: read it before a release, before changing how a frame is drawn, before adding
  or growing a 3D model or a texture, and when `bun run perf:check` fails. It holds the performance
  gate and its limits (`performance.json`), the budgets, the tools that measure the game against
  them (`bun run perf:check`, `perf:models`, `perf:run`, `perf:dev`, `perf:profile`), how to run
  them on a real phone, and the results of each review.
- `docs/3D_PIPELINE.md` is a proposal that is not being followed yet. Ignore it when making
  decisions; use it for inspiration only.

## Git

When asked to commit, commit on `master`. Make a branch only when the user asks for a pull request.

## Performance gate

The commit status `performance` says that a commit passed `bun run perf:check`. A pull request
shows it among its checks. Nothing enforces it: the `Deploy to GitHub Pages` action does not check
it (the user's decision, 2026-12-11), and there is no branch protection and no required check, by
the user's decision (2026-12-09). Don't propose them. So every pull request you open gets the status.
For one that changes no file in `paths` of `performance.json` (documentation, concept art),
GitHub sets it. For every other one, you set it:

1. Commit, and push the branch. The work tree must be clean.
2. Run `bun run perf:check` (about 6 minutes; Chrome, a GPU and `gh`). Run nothing heavy beside it:
   it measures times. It compares the game with the limits in `performance.json` and, when the
   work tree is clean, posts the status on `HEAD`.
3. Run it again after every new commit or rebase: the status belongs to one commit.

A commit made straight on `master` needs no run of its own, and neither does a deploy.

When it fails, fix the regression. Never raise a limit (`bun run perf:check --update`) without the
user's approval: say what the change costs and ask. `PERFORMANCE.md`, "The gate", has the rest.

## Tooling

Default to using Bun instead of Node.js.

- Use `bun <file>` instead of `node <file>` or `ts-node <file>`
- Use `bun test` instead of `jest` or `vitest`
- The frontend is built with Vite (see Frontend below); don't add `webpack` or `esbuild`
- Use `bun install` instead of `npm install` or `yarn install` or `pnpm install`
- Use `bun run <script>` instead of `npm run <script>` or `yarn run <script>` or `pnpm run <script>`
- Use `bunx <package> <command>` instead of `npx <package> <command>`
- Bun automatically loads .env, so don't use dotenv.

## APIs

- `Bun.serve()` supports WebSockets, HTTPS, and routes. Don't use `express`.
- `bun:sqlite` for SQLite. Don't use `better-sqlite3`.
- `Bun.redis` for Redis. Don't use `ioredis`.
- `Bun.sql` for Postgres. Don't use `pg` or `postgres.js`.
- `WebSocket` is built-in. Don't use `ws`.
- Prefer `Bun.file` over `node:fs`'s readFile/writeFile
- Bun.$`ls` instead of execa.

## Testing

Use `bun test` to run tests.

```ts#index.test.ts
import { test, expect } from "bun:test";

test("hello world", () => {
  expect(1).toBe(1);
});
```

## Frontend

The frontend uses **Vite** with React and React Three Fiber; keep it that way. Bun is still the
runtime, package manager, test runner and script runner, so Vite runs through Bun scripts:

```sh
bun run dev      # Vite dev server (game at /, rig review at /rig.html)
bun run rig      # Vite dev server, opening the rig review page
bun run viewer   # Vite dev server, opening the Blender model viewer (/viewer.html)
bun run build    # tsc --noEmit && vite build
bun run preview
```

- The dev scripts run Vite behind [portless](https://portless.sh): the server is at
  `https://stickarcade.localhost`, with the branch name in front in a git worktree
  (`https://<branch>.stickarcade.localhost`). `bun run portless get stickarcade` prints it.
  `PORTLESS=0 bun run dev` runs plain Vite on port 5173, listening on all interfaces for a phone on
  the same Wi-Fi.
- Pages are HTML entry points in the project root (`index.html`, `rig.html`, `viewer.html`) that
  load `src/**/main.tsx`. `rig.html` and `viewer.html` are dev-only tools and are not part of
  `vite build`.
- Static files (texture atlases, audio) live in `public/` and are referenced with `assetUrl()` from
  `src/game/assets.ts`.
- Don't replace Vite with `Bun.serve()` HTML imports.
