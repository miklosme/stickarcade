# Rigging: 2D animations → skeletons

Before any 3D modelling, every animated sprite gets one skeleton pose per original frame. A human
reviews those poses over the original art. Gameplay is untouched: frame counts, frame timing, origins,
masks and hit frames stay exactly as in the original. The 3D models will play these poses frame for
frame.

## Review

```sh
bun run rig        # opens http://localhost:5173/rig.html
```

The page plays each animation at true game speed (30 steps/s × the original `image_speed`) with the
skeleton drawn over the sprite.

- **Colours.** Red = near side (the character's right, toward the camera when facing right), blue =
  far side (behind the body), yellow = centre line. Hollow joints and dashed bones are **inferred**:
  they are hidden in the drawing, so their position is a guess.
- **Gameplay boxes.** The collision mask is shown, plus each hitbox, drawn bright on the frame where it
  spawns. Use these to check that a fist or foot reaches its hitbox.
- **Bone flags.** A real limb can't stretch, so a bone drawn much longer than its usual length gets
  flagged. A flag is either a misplaced point or a stretch in the original drawing; the notes say which.
- **Onion skin (O)** shows the previous (purple) and next (green) poses. **Interpolate (I)** previews
  the smooth in-between motion that the 3D version will show. The sprite itself always steps.
- **Facing left (M)** mirrors the view the way the game does (`image_xscale = -1`).
- **Clicking the stage** copies a reference such as
  `stickman s_stickman_punch frame 6: nearHand (now at 192, 63)` for feedback.

**In gameplay:** `bun run dev` draws every actor's rig over the running game (dev builds only;
production never includes it). It uses the same transform as each sprite (position, facing,
scale, rotation and fade), so you can see the skeletons in real play. The rigs are on at every
load. Press **R** for clean mode, to record footage: no rigs and no game UI (HUD, lives, the immortal
glow, flashes, floating scores, tutorial prompts); menus and the pause screen stay. Press **R** again
to bring both back.

The page is review only. Report problems in words, for example "punch frame 5: the near elbow should
be on the bend, around (150, 62)", and an agent applies them to the data.

## Data

Each character owns four files, and nothing else needs to change to rig it:

| File                                       | Holds                                                   |
| ------------------------------------------ | ------------------------------------------------------- |
| `src/rig/characters/<id>.ts`               | `Character`: label, skeleton topologies, game timing    |
| `src/rig/data/<id>.json`                   | `RigFile`: the poses (schema in `src/rig/skeletons.ts`) |
| `src/rig/characters/<id>.test.ts`          | runs the shared checks in `src/rig/rig-suite.ts`        |
| `src/rig/characters/__snapshots__/<id>...` | the expected bone-length flags                          |

Every character is already registered in `src/rig/characters/index.ts`. The review page lists a
character once its JSON has at least one animation.

In the pose file:

- `animations[sprite][frame]` holds one pose per original frame, in the same order. A pose maps joint
  id → `[x, y]` in **original sprite pixels**: `(0, 0)` is the top-left of the sprite frame, +Y is
  down, and pixel `x` covers `[x, x+1)`. Every sprite is authored facing right.
- Paired limbs keep their identity across frames: `near*` is always the same physical arm or leg.
- `frameMeta[sprite][frame].inferred` lists hidden joints, and `.scale` records squash and stretch
  of a drawn circle (for example the head on impact).
- `alternate[sprite]` lists joint pairs that swap on every second loop. It's used for animations drawn
  as half a cycle, such as the 4-frame run, which is one step.
- `notes[sprite]` records known quirks of the original art.
- `skeleton` names the default topology, and `skeletonFor[sprite]` overrides it for animations that
  need a different one (for example each crate type).

Playback timing and gameplay events (`image_speed`, loop/once/hold, hit frames and hitboxes, mask
switches, sounds) go in the character's `timing`, copied from `src/game/engine.ts`. The helpers are
in `src/rig/timing.ts`: `hitBox(dx, dy)` for `m_hit` and `spriteMask(name)` for a sprite's collision
box.

## Rigging a new character (for agents)

1. Read `src/game/engine.ts` for how the game uses each sprite: speed, which frames matter, masks,
   what the animation does in play. Look at every frame with `bun scripts/rig-sheet.ts <sprite>
--bare --scale 3` and with `bun scripts/rig-trace.ts <sprite>`. The tracer is built for line art;
   filled shapes need your own measurements.
2. Design the skeleton so a 3D model can be driven from it: the joints a modeller would rig, near
   and far limbs kept separate, rigid props (weapons, crate pieces) as two or more points so their
   rotation is known. Joint ids are camelCase; sides use the `near`/`far` prefix convention.
3. Place every joint on every frame, reading coordinates off the art, not guessing. Mark hidden joints
   as `inferred`. Put the art's quirks (stretches, smears, half cycles, offsets) in `notes`.
4. Check the overlays with `bun scripts/rig-sheet.ts <sprite> --scale 3` and fix what's off. Run
   `bun test` and explain every bone-length flag in the notes (or fix the point).
5. Look at it in the review page (`bun run rig`); make sure it plays at game speed and the gameplay
   boxes land where the game uses them.

## Fixing points (for agents)

1. Each pose is one line in the JSON. Frame `N` is the `N`-th line of that animation, counting from 0.
2. Read exact centreline coordinates off the drawing:
   `bun scripts/rig-trace.ts s_stickman_punch --frames 5-5`. It prints head-loop centres, stroke ends
   (hands, feet), junctions (neck, hips) and bends (elbows, knees).
3. Check the edit visually before reporting it done:
   `bun scripts/rig-sheet.ts s_stickman_punch --frames 4-6 --scale 4` writes
   `.cache/rig/s_stickman_punch.png` with the skeleton over the frames and a 10 px grid (thick lines
   every 50 px). Add `--bare` to see the art alone.
4. Run `bun test`. The bone-flag snapshot fails when a flag appears or disappears. Update it with
   `bun test -u` only when the change is intended, and keep the animation's note in step.

Conventions: `neck` sits where the chest-to-head line crosses the head circle (r = 16). On a straight
limb the elbow or knee goes where the bend would be (about 0.65 of the way down for arms, 0.5 for
legs). Inferred joints follow the visible limb on the same side of the body.

## Status

Every animated character and prop is rigged and **approved** by the user on 2026-11-29. The 3D
models and rendering phase is open.

| Character         | Sprites (frames)                               | Skeleton                                                          |
| ----------------- | ---------------------------------------------- | ----------------------------------------------------------------- |
| Stickman (player) | stand, run, punch, kick, headup, die (62)      | humanoid                                                          |
| Warrior           | `s_skeleton_` stand, run, attack, die (49)     | humanoid + sword and shield; the death uses loose debris pieces   |
| Octopus           | `s_oct_` stand, create, run, attack, die (113) | soft dome body with two eyes; 7-point tentacle in the attack      |
| Sheep             | `s_sheep_` run, jump, dead (16)                | quadruped; the dead sheep is a spinning fleece ball               |
| Bean              | `s_bean_` stand, run, bite, die, mud (55)      | body, jaw and limbs; the death is two halves; the mud is a splat  |
| Crates            | `s_box1`–`3`, `s_box_roll1`–`2` (105)          | one rigid crate (four corners and the brace); planks are separate |

Each character's `notes` (shown in the review page) list the judgment calls to check. Measuring
scripts that rebuild a character's poses from the pixels live in `scripts/rig-<id>-*.ts`; the
warrior's were not kept, so its JSON is the source.

UI, HUD and menus stay 2D and are out of scope.
