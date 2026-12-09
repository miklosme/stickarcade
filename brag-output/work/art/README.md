# Promo Video Chapter Art (`brag-output/work/art/`)

Finished 16:9 chapter illustrations and toy-robot character sheet for the 60-second StickArcade 3D promo video. Every picture was generated natively at 2K (`2720x1530`, exact 16:9) with no upscaling required, visually inspected at full resolution, and verified to contain zero text, letters, numbers, logos, or watermarks.

## Model & Command Shape

All final assets (including `robot-sheet.png` and all 8 chapter illustrations) were generated with **`google/gemini-nano-banana-3`** through the Vercel AI CLI shim (`brag-output/work/art/bin/ai` -> `exec bunx ai-cli "$@"`) driven by `brag-output/work/art/run.ts`:

```sh
bun --env-file=/home/miklosme/github/stickarcade-3D/.env \
  brag-output/work/art/run.ts <jobs.json>
```

Underlying per-image CLI invocation executed by `run.ts`:

```sh
brag-output/work/art/bin/ai image "<prompt>" \
  -i <ref1> -i <ref2> ... \
  -m google/gemini-nano-banana-3 \
  --aspect-ratio 16:9 \
  --provider-options brag-output/work/art/provider-options-2k.json \
  -o brag-output/work/art/candidates/<id>/<variant>.png \
  --api generateText --no-preview --timeout 240 --max-retries 0
```

Where `provider-options-2k.json` sets `{"google":{"imageConfig":{"imageSize":"2K"}}}` (producing native `2720x1530` PNGs).

Contact sheet (`contact.jpg`) was assembled with ImageMagick:

```sh
magick montage -label "1. swarm" swarm.png ... -tile 4x2 -geometry 680x383+12+12 -quality 92 contact.jpg
```

## Final Picks & Remaining Flaws

| File | Size | Model | Selected From | Remaining Flaw / Editor Note |
| --- | --- | --- | --- | --- |
| `robot-sheet.png` | 2720×1530 PNG | `google/gemini-nano-banana-3` | `candidates/robot-sheet/c1.png` | The scale-reference black bean on the bottom-left is drawn slightly smaller relative to the robots than in-game; purely a reference sheet. |
| `swarm.png` | 2720×1530 PNG | `google/gemini-nano-banana-3` | `candidates/swarm/edit1.png` (edit of `c2`) | One small blue-capped robot on the left side of the carried crate still shows a tiny sliver of an orange backpack, and the bottom-center orange robot holds a blank blue diagram sheet (no text); upper-left third sky is completely open. |
| `sculpt.png` | 2720×1530 PNG | `google/gemini-nano-banana-3` | `candidates/sculpt/edit4.png` (edit of `c1`) | The green robot's raised right hand sits very close to the purple robot's head in the lower-right foreground, and the far-left window edge occupies the outermost ~6% of the left third (the remaining left third is clean sunlit wall/bench). |
| `director.png` | 2720×1530 PNG | `google/gemini-nano-banana-3` | `candidates/director/c4.png` | The clapperboard slate shows faint empty white grid lines (strictly no text/letters/numbers); upper-right third sky is wide open and all limbs on the director and 4 mini stickmen are exact. |
| `review.png` | 2720×1530 PNG | `google/gemini-nano-banana-3` | `candidates/review/edit1.png` (edit of `c3`) | The Stickman's head top sits near ~28% from the top (still well clear of the top band, though a tall full-width headline should keep within the top 27% or sit centre-right where sky runs down to ~42%). |
| `band.png` | 2720×1530 PNG | `google/gemini-nano-banana-3` | `candidates/band/c2.png` | Three band robots instead of four (green variant omitted to keep the stage uncluttered and silhouettes crisp); faint upward spotlight cones tint the lower part of the top dusk sky band without hurting text legibility. |
| `painters.png` | 2720×1530 PNG | `google/gemini-nano-banana-3` | `candidates/painters/c3.png` | The far cypresses are painted onto the back sky canvas rather than standing as a separate fifth cutout board (four clearly separated flats: sky/cypresses, windmill+barn, golden trees+bushes, grass+soil); upper-left third is completely clear. |
| `finale.png` | 2720×1530 PNG | `google/gemini-nano-banana-3` | `candidates/finale/c3.png` | The windmill's top-left sail reaches up to ~25% from the top on the far left (x = 8–24%), while the entire centre and right top third (0–34% height above the Stickman's head) is completely clear open sky for a logo. |
| `backdrop-dark.png` | 2720×1530 PNG | `google/gemini-nano-banana-3` | `candidates/backdrop-dark/c1.png` | A subtle dark blurred wooden bench edge runs along the bottom ~12% and a faint dark window edge sits at the far-left ~8%, while the entire centre is calm, near-black, low-contrast negative space. |

## Directory Contents

- `robot-sheet.png`, `swarm.png`, `sculpt.png`, `director.png`, `review.png`, `band.png`, `painters.png`, `finale.png`, `backdrop-dark.png`: Final 2K PNG assets.
- `contact.jpg`: 4×2 contact sheet (`2816x878`) of the eight final chapter illustrations.
- `prompts/<name>.txt`: Exact prompt, model, and reference list used for each final pick.
- `candidates/<name>/`: Every generated candidate and follow-up edit with its `.prompt.txt`.
- `run.ts`, `provider-options-2k.json`, `bin/ai`, `jobs-*.json`: Generation runner, CLI shim, and batch configs.
