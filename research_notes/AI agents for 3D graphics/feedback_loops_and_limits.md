# AI agents for 3D graphics: feedback loops, evaluation methods and measured limits

Research date: 2026-11-29. Reader: a solo developer building a Three.js browser game who uses coding
agents to build stylized, skeleton-animated 3D characters and props from 2D concept renders and
per-frame 2D sprite poses, and reviews by eye.

How to read these notes:

- "Measured" means a number from a paper or benchmark. "Opinion" means a practitioner or vendor
  statement without a controlled measurement. Each bullet says which it is where it is not obvious.
- Model generation is stated for every result. "Old" means 2024 to early 2025 models (GPT-4V, GPT-4o,
  Claude 3.5 Sonnet, Gemini 1.5). "Mid" means 2025 models (GPT-5, Claude Sonnet 4, Gemini 2.5 Pro).
  "Recent" means 2026 models (GPT-5.4/5.5, Claude Opus 4.6/4.7, Gemini 3.x and later).
- Page contents were extracted with an automated fetch-and-summarise tool. Numbers below are as that
  tool reported them from the cited page. Where the tool flagged an inconsistency inside the source, it
  is noted. Spot-check any number that will carry weight in the final report.
- Some sources dated after June 2026 name models (for example "GPT-6 Astra", "Claude Opus 5", "Gemini
  3.8 Flash") that I could not cross-check against a second source. They are reported as the cited page
  states them.

## 1. What academic systems use LLM agents to create 3D content through code or tools, what architecture does each use, and what did it show?

### Takeaway

From 2024 to 2026 the field converged on one pattern: a planner, a code-writing agent, an executor
(Blender, CadQuery, OpenSCAD, a game engine), and a critic that looks at renders and sends corrections
back. Papers that ablate the loop show large gains on old models and on scene layout, and small or
mixed gains on shape fidelity with recent models; most 2025 to 2026 agent papers report qualitative
results only.

### Cited Findings

Scene and asset systems (Blender code)

- **SceneCraft** (arXiv 2 Mar 2024; Caltech, Google Research, Google DeepMind; GPT-4V, old). Architecture:
  LLM decomposer, planner that builds a relational scene graph (proximity, alignment, parallelism),
  coder that writes Blender code with a 0-to-1 scoring function per relation, an inner loop where a
  vision reviewer critiques the render and revises script and constraints, and an outer loop that
  learns a reusable skill library. Measured ablation (CLIP similarity / constraint score): BlenderGPT
  24.7 / 5.6; full SceneCraft 69.8 / 88.9; without learned library 48.3 / 64.5; without inner visual
  loop 32.8 / 26.1; without relation graph 19.4 / 3.2. Human study (22 responses, 10 pairs) preferred
  SceneCraft to BlenderGPT on text fidelity 76.8% vs 12.7%, composition 83.6% vs 11.4%, aesthetics
  74.5% vs 14.5%. Benchmark is 40 hand-written queries. — [SceneCraft, arXiv 2403.01248](https://arxiv.org/html/2403.01248v1)
- **BlenderAlchemy** (arXiv 26 Apr 2024; GPT-4V for generation and evaluation, DALL-E 3 for "visual
  imagination"; old). Architecture: edit generator proposes b program variants per iteration; a state
  evaluator compares two candidate renders pairwise; tournament selection; 4 iterations by 8 candidates;
  reversion keeps the best earlier state as a candidate; alternating "tweak" and "leap" edits; a
  text-to-image model generates a reference image from a text intent. Measured ablation on text-based
  material editing (CLIP ViT-B/32): full 28.2; no vision in generator or evaluator 25.7; no vision in
  generator only 27.8; no imagination (no generated reference image) 26.9; no reversion 25.8; no leap
  27.8; no tweak 26.6; BlenderGPT baseline 25.2. Cost: "just under $3" per material. Scope limited to
  material and lighting edits of existing scenes. — [BlenderAlchemy, arXiv 2404.17672](https://arxiv.org/html/2404.17672v1)
- **LL3M** (arXiv Aug 2025; GPT-4o for planner, retrieval, critic and verification, Claude 3.7 Sonnet
  for coding, Gemini 2.0 Flash as the VLM; old to mid). Six agents (planner, retrieval, coding, critic,
  verification, user feedback) on AutoGen with shared context. Three phases: initial creation,
  automatic refinement (critic renders 5 views with camera distance set from the bounding box, VLM
  critiques, coder patches the existing code, verifier checks each critique was resolved), then
  user-guided refinement. Measured: retrieval over 1,729 Blender 4.4 doc pages raised "complex
  operations" per script from 1.20 to 5.86 and cut errors from 3.29 to 2.43 (26%). Runtime: about 4
  minutes initial, about 6 minutes auto-refinement, about 38 seconds per user edit. About 59% of the
  paper's user-edit examples needed one instruction; the rest needed 3 to 4. Agent ablation is
  qualitative only. Stated limit: "the VLM may miss spatial artifacts"; a watering can's handles stayed
  disconnected after refinement; spatial-placement edits often needed several follow-ups while material
  and add-element edits usually needed one. — [LL3M, arXiv 2508.08228](https://arxiv.org/html/2508.08228v1)
- **VIGA, Vision-as-Inverse-Graphics Agent** (arXiv 2601.11109, v2 dated 22 Jan 2026; GPT-4o,
  Qwen3-VL-8B, Claude Sonnet 4, Gemini 2.5 Pro, GPT-5 for qualitative; mid). Architecture: starts from
  an empty scene and runs write, run, render, compare, revise. A Generator writes and executes scene
  programs; a Verifier inspects renders and has its own camera tools (`initialize_viewpoint`,
  `set_camera`, `investigate` with commands such as "rotate left", `set_visibility`, `set_keyframe`,
  `get_scene_info`). Memory is a sliding window of the last L iterations. No fine-tuning. Reported gains
  over one-shot baselines: abstract says +35.32% on BlenderGym, +117.17% on SlideBench, +124.70% on its
  new 30-task BlenderBench; the project page says +32.65%; the fetch tool read Table 2 as +118.12%
  (GPT-4o) and +289.80% (Qwen3-VL-8B) best-of-1 on BlenderGym. These figures do not agree with each
  other and need a manual check. Iteration caps: 10 rounds for quantitative runs, 100 for qualitative.
  Stated limits: performance is bounded by the base VLM and by inspection-tool fidelity, which "can miss
  fine geometric details"; long horizons strain context. — [VIGA, arXiv 2601.11109](https://arxiv.org/html/2601.11109v2); [VIGA project page](https://fugtemypt123.github.io/VIGA-website)
- **Planner-Actor-Critic for agent-augmented 3D modelling** (arXiv 2601.05016, Jan 2026; GPT-4.1 on
  Blender-MCP, LangGraph, with a React-Three-Fiber front end). Critic sees the viewport screenshot, scene
  metadata, execution summary and the plan's success criteria. No numeric comparison with the
  single-prompt baseline is given in the text. Stated limits: "the Actor does not always incorporate the
  Critic's feedback"; quality "often degrades or converges after about three iterations"; code-driven
  modelling leans on primitives; human intervention "can be constrained or ignored by agents". — [arXiv 2601.05016](https://arxiv.org/html/2601.05016v1)
- **SceneAssistant** (arXiv 2603.12238, Mar 2026). A VLM agent acts through scene APIs and receives a
  rendered image after each step; it can discard weak generated assets. Evidence is human evaluation and
  qualitative analysis. — [arXiv 2603.12238](https://arxiv.org/html/2603.12238v1)
- **HoloCode** (NeurIPS 2026). Code-centric multi-agent image-to-3D scene generation; a refiner agent
  renders the scene and edits Blender Python from visual feedback; code agents are trained with
  reinforcement-learning rewards for executability and spatial alignment. Numbers not retrieved. — [NeurIPS 2026 poster](https://neurips.cc/virtual/2026/poster/152551)
- **aDSL** (arXiv 2608.17975, 18 Aug 2026; Peking University). Claim (authors' argument): LLM-written 3D
  programs are brittle because programmatic interfaces do not match how LLMs reason; they co-design a
  DSL in which agents place geometry with relational operators instead of absolute coordinates, under a
  Plan-Execute-Critic loop. Search snippets of the prompt say the visual critic is told to "address one
  major issue per round", to use all views together, and to defer to a separate Code Critic when visual
  impression conflicts with it. Numbers not retrieved. — [aDSL, arXiv 2608.17975](https://arxiv.org/abs/2608.17975)
- **3D-Prog, Task-Adaptive Grounded 3D-Programmers** (arXiv 2610.02021, 1 Oct 2026; ETH/INSAIT group).
  Two ideas: Canonical Coordinate Framing (anchor inputs and outputs to one Euclidean frame to remove
  axis ambiguity, inconsistent scale and floating references) and Task-Adaptive Feedback. A search
  snippet says the VLM receives six orthographic views with depth mapping first, then the current asset
  overlaid on the reference from the second iteration. Numbers not retrieved. — [arXiv 2610.02021](https://arxiv.org/abs/2610.02021)
- **MeshCoder** (NeurIPS 2025). Not an agent loop: a shape tokenizer feeds a fine-tuned LLM that emits
  part-structured, editable Blender Python from a point cloud; reports IoU and Chamfer distance against
  Shape2Prog and PLAD. Headline averages not retrieved. — [MeshCoder, arXiv 2508.14879](https://arxiv.org/html/2508.14879v1)
- **Holodeck 2.0** (arXiv 2508.05899, Aug 2025). VLM-guided 3D world generation with editing from human
  feedback; its authors state that BlenderGPT and BlenderAlchemy focus on material replacement and
  perform poorly at placement. — [Holodeck 2.0, arXiv 2508.05899](https://arxiv.org/html/2508.05899v2)

CAD-generation agents

- **CADCodeVerify** (ICLR 2025; GPT-4, old). The VLM writes yes/no verification questions about the
  design, answers them from renders of the generated object, and feeds the answers back as corrections.
  Measured on CADPrompt (200 prompts with expert code): 7.30% lower point-cloud distance and 5.5% higher
  compile rate (v1 of the paper said 5.0% success rate). — [arXiv 2410.05340](https://arxiv.org/html/2410.05340v2)
- **CADSmith** (arXiv 2603.26512, 27 Mar 2026; CMU; Claude Sonnet generates, Claude Opus judges "to
  avoid self-confirmation bias"). Planner, coder with retrieval (155 API entries, 25 error patterns),
  deterministic executor, error-refiner inner loop (up to 3), VLM judge, refiner outer loop (up to 5).
  The judge receives numeric kernel measurements (volume, bounding box, centre of mass, face/edge/vertex
  counts, solid validity) plus three renders: isometric (elev 35, azim 45), high-angle rear (elev 65,
  azim 220), front profile (elev 10, azim 0). Measured on 100 prompts: zero-shot 95% execution, median
  IoU 0.8085, mean Chamfer 28.37; loop without vision 99%, median IoU 0.9563, mean Chamfer 18.19; full
  loop with vision 100%, median IoU 0.9629, mean Chamfer 0.74. On the hardest tier removing vision
  raised mean Chamfer from 1.42 to 49.68 and cut F1 from 0.85 to 0.74. 88 of 100 entries converged with
  no refinement iteration (average 0.13 iterations). Authors' position: renders without numbers give the
  model "little to act on", and numbers alone cannot detect false convergence. Three fixed views missed
  small gaps in a quadcopter frame. — [CADSmith, arXiv 2603.26512](https://arxiv.org/html/2603.26512v1)
- **Self-improving CAD agents with FEA feedback** (arXiv 2605.17448, May 2026; GPT-5.5, GPT-5.4, Claude
  Opus 4.7, Sonnet 4.6 in Codex and Claude Code harnesses; recent). See section 3 for the view-count
  ablation. With engineering-simulation feedback, mean requirement pass rose from 25.9% to 39.4%
  (single-part) and 15.0% to 36.1% (multi-part) after one retry; ten attempts reached 60.5% at about 7
  times the wall-clock (about 68 minutes per item). Strict passes stayed rare: 9 of 50 in the longest
  run. — [arXiv 2605.17448](https://arxiv.org/html/2605.17448)
- **Ortho2CAD** (arXiv 2607.08891, Jul 2026). CadQuery from orthographic drawings; "maximum improvement
  happens after the first loop", about 13.5% average relative IoU gain over the first GPT-5.5 pass
  (search-snippet figure). — [arXiv 2607.08891](https://arxiv.org/pdf/2607.08891)

Animation and engine agents

- **Cutscene Agent** (arXiv 2604.25318, 28 Apr 2026; Kuaishou). Director agent plus animation,
  cinematography, sound and "photographer" (visual feedback) subagents driving Unreal Engine through MCP.
  Animation is retrieved from an asset library and timed, not generated as keyframes. The visual loop
  screenshots the editor viewport, checks composition and visibility, and corrects cameras. No ablation
  of the visual loop. CutsceneBench totals (0 to 100): Claude Opus 4.6 50.2, GPT-5.4 42.4, Claude Sonnet
  4.6 41.7; failure modes are omitted pipeline steps, invented asset IDs, overlapping animation timings
  and uncovered camera segments. — [arXiv 2604.25318](https://arxiv.org/html/2604.25318v1)
- **ArtiMo** (arXiv 2608.20699, 21 Aug 2026; HKU). Zero-shot agent that animates articulated meshes:
  LLM/VLM planning grounded in URDF kinematic constraints, plus a "visual self-improvement loop" in
  which animations are rendered into compact keyframes and motion cues that the VLM uses to diagnose and
  correct errors. Benchmark covers 21 articulated object categories. Abstract claims it "significantly
  outperforms baselines"; no numbers retrieved. — [ArtiMo, arXiv 2608.20699](https://arxiv.org/abs/2608.20699)

### Inferences

- The loop that has the best published evidence is not "look at a render and try again". It is a
  render loop with (a) a structured intermediate representation (SceneCraft's relation graph, aDSL's
  relational operators, CADSmith's design plan), (b) numeric state alongside images, and (c) a way to
  revert a bad edit. The largest single ablation drop in SceneCraft came from removing the relation
  graph, not the visual loop.
- For this project the per-frame pose JSON and the frozen engine numbers already play the role of the
  structured representation. The closest published analogues to "build a model from a concept render"
  are VIGA, 3D-Prog and the image-to-3D tracks of 3DCodeBench and P3D-Bench (section 2).
- Stated limits recur across papers written with different models: critics miss spatial artifacts,
  actors ignore critic feedback, and gains flatten after roughly one to three rounds.

### Gaps

- 3D-GPT and the original Holodeck: no results retrieved in this pass.
- HoloCode, aDSL, 3D-Prog, ArtiMo and SimWorlds (arXiv 2607.01766): only abstracts or snippets were read;
  their ablation tables were not retrieved.
- VIGA's BlenderGym gain is reported as three different numbers; the paper's Table 2 needs a manual read.
- No academic system was found that targets Three.js or glTF skeletal characters specifically. P3D-Bench
  (section 2) is the only benchmark found that scores Three.js output.

## 2. What benchmarks measure agent performance on 3D editing and creation, how do frontier models score, how do they compare with human experts, and where do they fail?

### Takeaway

Old models were 2 to 10 times worse than ordinary Blender users on BlenderGym. Recent models (2026)
write code that runs almost every time once they can retry, but shape and part-level fidelity remain
well below reference: the best model in the newest multi-part benchmark matches about half the parts,
and spatial-reasoning benchmarks still show 20 to 55 point gaps to humans.

### Cited Findings

3D editing and creation benchmarks

- **BlenderGym** (CVPR 2025; old models). 245 hand-built scenes in five tasks: procedural geometry 50,
  lighting 40, procedural material 40, blend shape 75, object placement 40. 13 VLM systems tested
  (GPT-4o, GPT-4-Turbo, Claude 3.5 Sonnet, Claude 3 Haiku, Gemini 1.5 Flash and open models). Human
  baseline: 10 average Blender users on about 20% of instances, 8 minutes per instance to match average
  VLM runtime. Humans beat every system on every metric. Best-VLM versus human photometric loss: blend
  shape 9.140 vs 0.934, geometry 6.747 vs 1.269, material 3.653 vs 0.629, lighting 2.410 vs 1.239;
  placement Chamfer 8.324 vs 1.532 (ratios of about 1.9 to 9.8 times, computed from the table). Open
  models failed to produce executable code on more than 75% of geometry or material instances in
  several cases. Named failure modes: failing to capture subtle visual differences, non-executable
  scripts, and code changes that do not reflect the difference the model itself identified. — [BlenderGym, arXiv 2504.01786](https://arxiv.org/html/2504.01786v1)
- **BlenderGym with newer models:** no published rerun with GPT-5-class, Claude 4-class or Gemini 3-class
  models was found. VIGA (Jan 2026) reports relative gains on it with GPT-4o and Qwen3-VL-8B only. — [VIGA, arXiv 2601.11109](https://arxiv.org/html/2601.11109v2)
- **3DCodeBench** (arXiv 2606.01057, 31 May 2026; Google DeepMind, USC; recent models). Procedural 3D
  modelling in Blender via code; 212 object categories, about 26K object-code pairs from Infinigen, 212
  evaluation instances, about 3,100 human arena votes. Single-shot executability: Claude Opus 4.7 0.910,
  GPT-5.5 0.906, GPT-5.4 0.866, Claude Sonnet 4.6 0.804, GPT-5.4 mini 0.731, Gemini 3.1 Pro 0.725, Gemma
  4 31B 0.582, Gemini 3.1 Flash Lite 0.575, Claude Haiku 4.5 0.502, Gemini 3 Flash 0.481, Gemini 3.5
  Flash 0.464. Gemini 2.5 Pro and GPT-5.4 Nano were excluded for executability below 10%, about 85% of
  which was Blender 4.x to 5.0 API drift. With up to two retries on execution errors, executability rose
  to 0.93 to 1.00 for every model (aggregate 0.692 to 0.972). Remaining failures after code runs:
  disconnected or floating components ("physical plausibility" named as "the primary bottleneck beyond
  Executability"), degenerate fragments, simplistic floating primitives. Executability was the weakest
  correlate of human preference. Gemini 3.5 Flash came within about 44 Elo of the top model (GPT-5.5) at
  about one-eighth of the cost. — [3DCodeBench, arXiv 2606.01057](https://arxiv.org/html/2606.01057v1)
- **P3D-Bench** (arXiv 2606.11152, v4 listed 14 Oct 2026; Nanjing University; newest models).
  Text-to-3D, image-to-3D (multi-part, from one rendered image) and assembly tasks, 100 cases each;
  output formats JSON, OpenSCAD, CadQuery and Three.js. Models as named on the page: GPT-6 Astra, Claude
  Opus 5, Gemini 3.8 Flash, Grok 4.6, Kimi K3, Qwen3.8-Max, GLM-5.3, DeepSeek V4.1 Flash, Doubao Seed 2.1
  Pro, plus domain models Text2CAD, Cadrille, CAD-Coder. Best model (GPT-6 Astra): image-to-3D geometry
  score 58.9, judge 60.9, validity 99.6%; assembly geometry 68.2, part score 62.3; parametric text-to-3D
  geometry 68.8, judge 92.8. Best part-level results: PartMatch F1 about 0.52 (precision about 0.59,
  recall about 0.51). For Gemini on image-to-3D, the semantic judge score was about 0.65 and the
  geometric judge score about 0.43: models "capture global shape and identity but miss precise
  parametric geometry". Multi-part assembly is harder than single parts. Three.js output scored poorly
  on topology and part metrics because triangulated meshes are not guaranteed watertight. Fine-tuned
  domain models scored far below general models (Cadrille image-to-3D geometry 21.7; CAD-Coder 7.1). — [P3D-Bench, arXiv 2606.11152](https://arxiv.org/html/2606.11152)
- **CAD benchmarks listed but not read in depth:** BenchCAD (17,900 execution-verified CadQuery programs,
  106 part families, arXiv 2605.10865), Text2CAD-Bench (CadQuery 2.4, up to three retries with error
  feedback, arXiv 2605.18430), CADPrompt (200 prompts, ICLR 2025). — [BenchCAD](https://arxiv.org/pdf/2605.10865); [Text2CAD-Bench](https://arxiv.org/pdf/2605.18430); [CADPrompt, arXiv 2410.05340](https://arxiv.org/html/2410.05340v2)
- **CutsceneBench** (Apr 2026): tool-call correctness is near ceiling for top models (Claude Opus 4.6
  100.0 on several structural checks) while judged output quality tops out at 50.2 of 100;
  cinematographic quality ranged 4.4 to 13.2 of 25. — [Cutscene Agent, arXiv 2604.25318](https://arxiv.org/html/2604.25318v1)

3D spatial reasoning benchmarks

- **EASI study** (arXiv 2508.13142, v4 27 Nov 2025; GPT-5, Gemini 2.5 Pro, Grok-4; mid). Best model
  versus human: VSI-Bench 55.03 vs 79.2; SITE 61.88 vs 67.5; MMSI 41.80 vs 97.2; OmniSpatial 59.90 vs
  92.63; MindCube 63.56 (Grok-4) vs 94.55; STARE 54.59 vs 96.50; CoreCognition 84.37 vs 86.98; SpatialViz
  51.27 vs 82.46. GPT-5 reached human level on metric measurement and spatial relations; it stayed far
  below on perspective-taking, mental reconstruction, deformation and assembly, and comprehensive
  reasoning, scoring below random on two mental-reconstruction subtasks. Proprietary models had no
  decisive edge over open models on the hardest tasks. — [EASI, arXiv 2508.13142](https://arxiv.org/html/2508.13142v4)
- **SpatiaLab** (ICLR 2026; arXiv 2602.03916). 1,400 questions in six categories (relative positioning,
  depth and occlusion, orientation, size and scale, navigation, 3D geometry). Multiple choice: best
  model InternVL3.5-72B 54.93% vs human 87.57%. Open-ended: best GPT-5-mini 40.93% vs human 64.93%. — [SpatiaLab, arXiv 2602.03916](https://arxiv.org/abs/2602.03916)
- **Spatial-DISE** (ICLR 2026; arXiv 2510.13394). 28 models, most "slightly above random chance and far
  below the human baseline"; largest gap on multi-step multi-view reasoning (search-snippet level). — [Spatial-DISE](https://arxiv.org/html/2510.13394v2)
- **BedBench, "Where Do Vision Language Models Fail at 3D Reasoning?"** (arXiv 2610.39639, 29 Oct 2026).
  13 procedurally generated 3D tasks, 16 models (12 open-weight, 4 frontier). The human-model gap is
  "concentrated, not spread across a shared difficulty axis". Largest gap: per-colour counting, human
  93.3% vs best model 7.2%. A linear probe recovered the counts at 65.0% where the model answered 3.0%,
  so the information is present in the representation and not used. Reasoning, scaling and extra visual
  cues "help individual judgments but do not make exact answers reliable". — [arXiv 2610.39639](https://arxiv.org/abs/2610.39639)
- **Occlusion and volumetric benchmark** (arXiv 2605.20448, May 2026): the same six models showed a 50+
  point gap between conditions with scenes, prompts and scoring held constant; reflection-related
  optical geometry collapsed to 1 to 7% (search-snippet level). — [arXiv 2605.20448](https://arxiv.org/pdf/2605.20448)

### Inferences

- Between old and recent models the failure moved. In 2024 to early 2025 the dominant failure was code
  that did not run and edits that did not match the stated intent. In 2026 the code runs; what is left
  is geometry that is recognisable and semantically right but wrong in proportion, part count, part
  attachment and exact placement. That is the same class of error the user of this project already
  reported (silhouette roughly right, likeness wrong).
- The human-expert comparison exists only for old models (BlenderGym). No 2026 benchmark found here
  re-measures human versus agent on 3D creation, so "frontier models still trail humans" is supported
  for spatial reasoning (2025 to 2026 data) and for part-level fidelity against reference, and is
  unverified for timed editing tasks.
- Cheap models are close to expensive ones on human preference in 3DCodeBench (44 Elo at one-eighth
  cost), and proprietary models hold no decisive edge on the hardest spatial tasks in EASI. Model choice
  matters less than loop and tooling for this kind of work, on the evidence available.

### Gaps

- No BlenderGym leaderboard with 2026 models was found.
- VSI-Bench, MindCube and OmniSpatial numbers for Gemini 3.x, GPT-5.5 and Claude Opus 4.7 or later were
  not retrieved; one March 2026 paper (World2Mind, arXiv 2603.09774) reports Gemini 3 Pro, GPT-5.2 and
  Claude Opus 4.6 on a small VSI-Bench subset but the table was not read.
- P3D-Bench's "NoOE" metric (Gemini 3.8 Flash: CadQuery 93%, Three.js 16%) was not defined in the
  extracted text; it probably concerns open edges or watertightness. Check before citing.
- No benchmark was found for stylized character modelling, rigging or skinning by code-writing agents.

## 3. How much does visual feedback help? Render-and-inspect loops, number and choice of camera views, verifier quality versus generator quality, and compute spent on verification versus generation

### Takeaway

Feedback on execution errors is the largest and most reliable gain. Visual feedback helps most when the
baseline is weak, when the target is text and not an image, and when it is paired with numbers; with
recent models on image-to-3D tasks the measured gain from visual self-critique is small and sometimes
negative. A handful of well-chosen views is enough, more views can hurt, and at larger budgets the
verifier deserves more compute than the generator.

### Cited Findings

Size of the gain

- Execution-error feedback (recent models): two stateless retries raised executability from 0.692 to
  0.972 on aggregate and improved penalised SigLIP-2 similarity on all 22 model-track cells (image track
  +0.048 to +0.365, text track +0.018 to +0.083). Wrapping eight models in native coding-agent harnesses
  (600 to 900 s budget) raised executability from 0.747 to 0.973 (+22.6 points) but on the shared
  successful subset changed SigLIP-2 by -0.010, Chamfer by +0.001 and Uni3D by -0.003: the harness
  "addresses simple API usage errors" and does not improve shape fidelity. — [3DCodeBench, arXiv 2606.01057](https://arxiv.org/html/2606.01057v1)
- Visual self-critique (recent models; previous code plus four turntable renders, plus four reference
  images on the image track; up to two rounds; revert if the fix fails to render): on text-to-3D,
  SigLIP-2 changed by +0.0030 to +0.0085 for all five models; on image-to-3D it was negative for four of
  five models (-0.0062 to -0.0088), with win/lose counts such as 36/46 and 21/36. Authors' explanations:
  image-task baselines were already near ceiling (0.78 to 0.81), and the metric weights global
  appearance so "a geometrically improved fix that changes a leg's silhouette can score as a loss"; they
  hypothesise, without testing, that Chamfer or Uni3D would flip the sign. Also measured: the strongest
  backbone tested was "the most conservative critic", accepting 41% of baselines at the first check with
  an 11% revert rate, against 26 to 28% revert rates for smaller models. — [3DCodeBench appendix D.2, arXiv 2606.01057](https://arxiv.org/html/2606.01057v1)
- Multi-turn visual review (newest models): on a 100-case hard image-to-3D OpenSCAD subset, Gemini's
  geometry score went from 0.526 to 0.542, judge score 0.552 to 0.586, overall 53.88 to 56.38, using an
  average 8.82 turns; 66% of runs hit the ten-turn cap. — [P3D-Bench, arXiv 2606.11152](https://arxiv.org/html/2606.11152)
- Visual plus numeric feedback (recent models): CADSmith median IoU 0.8085 zero-shot, 0.9563 with the
  loop and numeric measurements but no renders, 0.9629 with renders added; renders mattered most in the
  tail (mean Chamfer 18.19 without vision, 0.74 with). — [CADSmith, arXiv 2603.26512](https://arxiv.org/html/2603.26512v1)
- Old models: removing SceneCraft's inner visual loop cut the constraint score from 64.5 to 26.1 (on
  top of removing the library); removing all vision from BlenderAlchemy cut CLIP from 28.2 to 25.7,
  equal to the no-loop BlenderGPT baseline at 25.2; CADCodeVerify gave 7.30% lower point-cloud distance.
  — [SceneCraft](https://arxiv.org/html/2403.01248v1); [BlenderAlchemy](https://arxiv.org/html/2404.17672v1); [CADCodeVerify](https://arxiv.org/html/2410.05340v2)
- Where the gain lands in time: Ortho2CAD reports "maximum improvement happens after the first loop";
  the Planner-Actor-Critic paper reports quality converging or degrading after about three iterations;
  CADSmith needed zero refinement iterations for 88% of cases. — [Ortho2CAD](https://arxiv.org/pdf/2607.08891); [arXiv 2601.05016](https://arxiv.org/html/2601.05016v1); [CADSmith](https://arxiv.org/html/2603.26512v1)
- Reference images generated from text: a generated reference photo alone lowered text-to-3D scores for
  most models (Gemini 3 Flash executability 0.81 to 0.54); text plus photo recovered most of the loss
  and gave small net gains for three of six models (+0.005 to +0.014 SigLIP-2). In BlenderAlchemy (old),
  removing the generated reference image cost 1.3 CLIP points (28.2 to 26.9). — [3DCodeBench appendix D.3](https://arxiv.org/html/2606.01057v1); [BlenderAlchemy](https://arxiv.org/html/2404.17672v1)

Number and choice of views

- View-count ablation with recent models (IoU at 0 / 7 / 21 judge views): GPT-5.5 on Fusion 360 0.397 /
  0.515 / 0.505 and on S2O 0.444 / 0.583 / 0.581; GPT-5.4 0.410 / 0.510 / 0.502 and 0.577 / 0.585 /
  0.617; Claude Opus 4.7 Max 0.523 / 0.529 / 0.510 and 0.600 / 0.603 / 0.613; Opus 4.7 xhigh 0.494 /
  0.504 / 0.503 and 0.609 / 0.590 / 0.592. Authors: "extra images can add inspection burden without
  adding information." Models that started lower gained more from views; the model that started highest
  gained almost nothing. — [arXiv 2605.17448](https://arxiv.org/html/2605.17448)
- Views used by published systems: BlenderGym gives the VLM two views per scene with at least one
  "comprehensive" and scores on at least three; LL3M renders five with camera distance fitted to the
  bounding box; CADSmith uses three fixed views chosen for different feature types; 3DCodeBench uses a
  four-view turntable; GPTEval3D uses four or nine views in a grid with RGB and surface normals; a 2026
  VLM-judge protocol uses a fixed 24-view rig for evaluation. — [BlenderGym](https://arxiv.org/html/2504.01786v1); [LL3M](https://arxiv.org/html/2508.08228v1); [CADSmith](https://arxiv.org/html/2603.26512v1); [3DCodeBench](https://arxiv.org/html/2606.01057v1); [GPTEval3D](https://arxiv.org/html/2401.04092v2); [VLM-judge protocol, arXiv 2606.18451](https://arxiv.org/html/2606.18451)
- Fixed views miss things: CADSmith's three views missed small gaps in one part; VIGA gives the verifier
  camera-control tools for this reason. Practitioner report: in the img2threejs skill, "a hat at hip
  height and a floating charm all survived eight front-only review rounds", hence its turntable gate. — [CADSmith](https://arxiv.org/html/2603.26512v1); [VIGA](https://arxiv.org/html/2601.11109v2); [img2threejs SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)

Verifier quality and compute split

- BlenderGym (old models): VLM verifiers' pairwise agreement with humans peaked at 0.66 (Claude 3.5
  Sonnet) against 0.79 human-to-human and 0.5 chance (7,950 judgements from 50 people). Scaling the
  verifier (more reselection queries, k from 1 to 64) improved results; a scaled open model
  (InternVL2-8B) beat unscaled or lightly scaled GPT-4o and Claude 3.5 Sonnet as verifier. Compute split:
  with fewer than 30 total queries a verification share of 0.33 ranked first; above 100 queries a share
  of 0.73 ranked first; conclusion "more total compute benefits from a higher share of verification".
  One verifier (Qwen) favoured the second candidate regardless of order. — [BlenderGym, arXiv 2504.01786](https://arxiv.org/html/2504.01786v1)
- Different model for judging: CADSmith uses a stronger, different model as judge "to avoid
  self-confirmation bias" (design choice, not separately ablated). — [CADSmith](https://arxiv.org/html/2603.26512v1)
- Anthropic (opinion backed by internal experiments, 24 Mar 2026): agents "reliably skew positive when
  grading their own work"; "tuning a standalone evaluator to be skeptical turns out to be far more
  tractable" than making a generator self-critical; the evaluator "is still an LLM that is inclined to
  be generous towards LLM-generated outputs". Out of the box the QA agent would find real issues then
  "talk itself into deciding they weren't a big deal and approve the work anyway". With Opus 4.6 the
  evaluator still gave "real lift" only for work at the edge of what the generator does reliably alone.
  — [Anthropic, Harness design for long-running application development](https://www.anthropic.com/engineering/harness-design-long-running-apps)
- Cost: the same Anthropic post reports a solo run at 20 minutes and $9 versus a full
  planner-generator-evaluator harness at 6 hours and $200 (Opus 4.5), and a later simplified harness at
  3 hours 50 minutes and $124.70 (Opus 4.6) in which three QA rounds cost $10.39 of the total. — [Anthropic, same post](https://www.anthropic.com/engineering/harness-design-long-running-apps)
- Position bias in pairwise judging: about 26% of raw VLM verdicts flipped when presentation order was
  swapped; keeping only order-consistent verdicts raised agreement from 0.333 to 0.714 in one baseline
  (open 7B to 8B judges). — [arXiv 2606.18451](https://arxiv.org/html/2606.18451)

### Inferences

- The published evidence supports a ranking for where loop effort pays: (1) make errors visible to the
  agent automatically, (2) give numbers next to pictures, (3) add a few views chosen to expose the
  features that matter, (4) add a separate sceptical judge, (5) only then add more rounds. More rounds
  past the first one to three have little measured benefit.
- Visual self-critique against a reference image by the same model is the weakest link with recent
  models: it produced more losses than wins on image-to-3D in 3DCodeBench. The paper's caveat applies
  (the metric may have punished real geometric fixes), but the result is still a warning against trusting
  "I compared it with the reference and it matches".
- For a reviewer who judges by eye, the BlenderGym verifier result (0.66 agreement against 0.79 between
  humans, old models) and Anthropic's leniency observation (2026 models) point the same way: an automated
  critic can filter obvious failures and rank candidates, and it cannot replace the human's final
  likeness judgement.
- Seven views was the sweet spot in the one direct ablation. For a symmetric character under an
  orthographic game camera, the views that carry information are the in-game camera view, a side view,
  a top or three-quarter view, and close crops of identity features; a 21-view sweep is not supported.

### Gaps

- No study isolates orthographic against perspective critic views, or measures normal, depth or
  wireframe passes as critic inputs. GPTEval3D ensembles RGB and normals but the per-input ablation was
  not retrieved.
- No recent-model replication of BlenderGym's verifier-scaling and compute-split result was found.
- The CADSmith judge-model choice and the VIGA verifier tools are not ablated in the text retrieved.

## 4. VLM weaknesses that matter for 3D work, and reported mitigations

### Takeaway

The measured weak points are exactly the ones 3D likeness work depends on: small differences between
two near-identical images, spatial offsets and viewpoint changes, fine orientation angles, perspective
taking, counting, and exact proportions. Prompt-level tricks give a few points at most; the mitigations
with evidence are computed difference images, coordinate labels and a shared coordinate frame, numeric
measurements, and moving the comparison out of the model into a script.

### Cited Findings

Measured weaknesses

- **Subtle differences between two images** (VLM-SubtleBench, ICLR 2026; mid models): about 13K
  image-pair questions over ten difference types. Human 95.5; GPT-5-thinking 77.8; o3 75.7; Gemini 2.5
  Pro 68.2; random 43.3. By type for GPT-5-thinking versus human: spatial 59.9 vs 95; temporal 60.2 vs
  93; viewpoint 68.5 vs 98; quantity 79.9 vs 97; state 80.7 vs 93; existence 85.4 vs 97; attribute 83.6
  vs 92. Gemini 2.5 Pro scored 44.8 on spatial. Sensitivity (GPT-4o, synthetic): a colour change needed
  about a 25% brightness shift for over 70% accuracy and 5% shifts were near random; stable viewpoint
  detection needed translations of about 27% of image height; counting dropped from about 80% with 5
  objects to about 60% with 10 or more. Fine-tuning helped spatial least (39.5 to 47.0). — [VLM-SubtleBench, arXiv 2603.07888](https://arxiv.org/html/2603.07888)
- **Small rendering differences** (DiffSpot, arXiv 2605.29615, May 2026; 13 frontier VLMs, zero-shot):
  web screenshots differing in CSS properties; the best model identified 40.7% of true changes; recall
  on the hard tier was below 23% for every model; "neither pixel-level change nor CLIP image distance
  reliably predicts recall". No human baseline seen. — [DiffSpot](https://huggingface.co/papers/2605.29615.md)
- **Cross-image matching** (VLM2-Bench, 2025): the best commercial models fell short of humans by over
  30% on linking matching visual cues across images. — [VLM2-Bench, arXiv 2502.12084](https://arxiv.org/html/2502.12084v4)
- **Object orientation** (DORI, arXiv 2603.11410, 12 Mar 2026; 24 models; 33,656 questions): best coarse
  (categorical) accuracy 54.2%, best granular (metric angle) accuracy 45.0%; largest failures on compound
  rotations and inter-object reference frames; authors say models "rely on categorical heuristics rather
  than geometric reasoning". Earlier versions of the same paper report different figures (64.2% / 42.9%
  with 26 models; 54.2% / 33.0% with 15), and v2 of the 2026 submission is marked withdrawn. — [DORI, arXiv 2603.11410](https://arxiv.org/abs/2603.11410); [DORI 2025 version](https://arxiv.org/pdf/2505.21649)
- **Perspective taking and mirrored views** (FlipSet, arXiv 2602.15892, 2026; 103 models): on a
  180-degree rotation task 91.3% of models scored below the 25% chance level and 75.88% of errors were
  egocentric (answering from the model's own viewpoint); chain-of-thought "fails to mitigate and often
  amplifies" the bias. EASI names perspective-taking as the most prevalent challenge for GPT-5. — [FlipSet, arXiv 2602.15892](https://arxiv.org/html/2602.15892); [EASI](https://arxiv.org/html/2508.13142v4)
- **Counting and exact properties** (BedBench, Oct 2026): per-colour counting, human 93.3% vs best model
  7.2%; supplying counts as text, reasoning and extra cues did not make exact answers reliable. — [arXiv 2610.39639](https://arxiv.org/abs/2610.39639)
- **Proportion and parametric geometry** (P3D-Bench, 2026 models): semantic judge about 0.65 against
  geometric judge about 0.43 for the same outputs; part match F1 about 0.52 for the best model. — [P3D-Bench](https://arxiv.org/html/2606.11152)
- **Pose and limb angles:** see section 8. LLMs showed "poor comprehension of joint rotations, including
  directional recognition and quantity" (old models); arms were judged good in 12.8 to 14.3% of
  generated motions. — [arXiv 2505.21531](https://arxiv.org/html/2505.21531v2)
- **Vendor-stated limits** (Anthropic vision documentation, current as of Nov 2026): "Claude's coordinate
  and localization outputs are approximate"; Claude "might hallucinate or make mistakes when
  interpreting low-quality, rotated, or very small images under 200 pixels"; counts are approximate,
  "especially with large numbers of small objects". Images above the model's native limit are downscaled:
  2,576 px long edge and 4,784 visual tokens for Claude 4.7 and later, with each 28 by 28 px patch one
  token; a 3840 by 2160 image is reduced to 2576 by 1449. — [Anthropic vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)
- **Practitioner statements (opinion):** Dave Snider (13 Mar 2026) writes that Claude "always fails" at
  spatial analysis in 3D but works from a set of 2D images given a reference vocabulary, and that it
  "will tell you it can" read an STL when it is guessing. LL3M's authors: "the VLM may miss spatial
  artifacts". — [Claude tips for 3D work](https://www.davesnider.com/posts/claude-3d); [LL3M](https://arxiv.org/html/2508.08228v1)

Mitigations and how much they helped

- **Computed difference images:** in VLM-SubtleBench (GPT-5-main, base 71.3 average), a subtract image
  raised spatial from 50.1 to 55.4 and viewpoint from 57.5 to 60.0; highlight gave the best average at
  71.5; overlap 70.2; grid 70.6; side-by-side concatenation into one image 68.2, worse than separate
  images in 9 of 10 categories; chain-of-thought 73.1 (+1.8); two-step reasoning 71.0 because the first
  step often said "no difference". — [VLM-SubtleBench](https://arxiv.org/html/2603.07888)
- **Grids, axes and coordinate labels:** a grid overlay raised localisation IoU from 0.27 to 0.56 on COCO
  in one study (search-snippet level, arXiv 2411.18270); a 2026 EMNLP Findings paper reports scaffolds
  improving a grid spatial-planning task by "up to 34.0 percentage points", tied to fewer grounding
  errors; a board-game study found grid lines alone gave small gains while explicit coordinate labels
  mattered most, for weaker models; SketchVLM found grid prompting improved GPT-5's annotation precision
  and hurt Gemini 3 Pro Preview; a panoramic study found 1-pixel lines enough and a 10 by 10 grid worse
  than 5 by 5. — [arXiv 2608.21170](https://arxiv.org/abs/2608.21170); [grid-augmented vision, arXiv 2411.18270](https://arxiv.org/html/2411.18270v1); [SketchVLM, arXiv 2604.22875](https://arxiv.org/pdf/2604.22875); [panoramic affordance, arXiv 2603.15558](https://arxiv.org/pdf/2603.15558)
- **Shared coordinate frame and orthographic views:** 3D-Prog (Oct 2026) anchors inputs and outputs to
  one canonical frame to remove "axis ambiguity, inconsistent metric scale, and floating references" and
  uses six orthographic views with depth plus an overlay of the current asset on the reference
  (authors' claims; numbers not retrieved). aDSL replaces absolute coordinates with relational operators.
  — [3D-Prog, arXiv 2610.02021](https://arxiv.org/abs/2610.02021); [aDSL](https://arxiv.org/abs/2608.17975)
- **Numeric measurements next to renders:** CADSmith's kernel measurements took median IoU from 0.8085 to
  0.9563 before any renders were added. — [CADSmith](https://arxiv.org/html/2603.26512v1)
- **Normals as a second pass:** GPTEval3D gives the judge RGB and world-space normal renders and
  ensembles over input types and layouts (2024). — [GPTEval3D](https://arxiv.org/html/2401.04092v2)
- **Debug markers and data dumps (opinion):** red spheres as position markers, preset camera angles
  (`iso`, `top`, `front`, `left`), custom camera position and look-at in Three.js Y-up coordinates, and
  a JSON file of positions read alongside the screenshots. — [Dave Snider](https://www.davesnider.com/posts/claude-3d)
- **Scripts measure, the model judges, gates decide (practitioner method, 2026):** the img2threejs agent
  skill computes silhouette IoU, a 64 by 64 luma-grid SSIM/tonal/edge signal, an interior difference
  measured inside the silhouette, per-feature crops of the visible footprint, self-intersection and
  attachment-anchor checks, and a turntable gate; it requires deterministic checks to pass before the
  model's vision is consulted; a pass fails if any identity-defining feature is below its own threshold
  even when the global score passes; one correction group per loop (camera, silhouette, face, clothing,
  accessory, materials, lighting); caps of 3 corrections per pass and 6 total. Its notes include "a pair
  wrong the same way on both sides still passes" and "never claim 'done' when only 'improved'". — [img2threejs SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)
- **Order-swap for pairwise judgements:** ask both orders and keep consistent verdicts (about 26% flip
  otherwise). — [arXiv 2606.18451](https://arxiv.org/html/2606.18451)
- **What did not help:** chain-of-thought on mirrored and rotated views (FlipSet); denser grids;
  concatenating reference and render into one image (SubtleBench); extra views past about seven. — [FlipSet](https://arxiv.org/html/2602.15892); [VLM-SubtleBench](https://arxiv.org/html/2603.07888); [arXiv 2605.17448](https://arxiv.org/html/2605.17448)

### Inferences

- For "does my render match the concept art", the model's unaided comparison is weakest on the spatial
  and viewpoint differences that decide likeness (59.9 and 68.5 against 95 and 98 for humans with a 2025
  model). The best-supported fix is to compute the difference outside the model (difference image,
  silhouette overlap, per-feature crops, measured ratios) and hand the model the result. Recent models
  may be better than these 2025 numbers; no source measured that.
- Facing-left as a mirror image and per-frame pose angles sit directly on the two worst-measured skills
  (perspective taking under 180-degree flips, metric angle estimation). Pose correctness should be
  checked numerically from the pose data (joint angles, projected joint positions against the sprite)
  and not by asking a model whether two poses look the same.
- Give reference and render as separate labelled images at matched scale, not as one stitched sheet,
  when the model must find differences; the stitched sheet scored worse in the one controlled test. The
  img2threejs practice of a side-by-side comparison sheet contradicts this and has no measurement behind
  it.
- Small identity features need crops. With a 2,576 px long-edge limit and failures under about 200 px, a
  feature that occupies a few dozen pixels of a full-body render is below what the model reads reliably.

### Gaps

- No controlled study was found of silhouette overlays, wireframes, depth passes or gridded renders as
  inputs to a 3D critic agent. The grid evidence comes from 2D grounding and board tasks.
- No measurement was found of VLM accuracy at judging proportions (for example head-to-body ratio) in
  rendered characters.
- DiffSpot and several grid studies were read at snippet level only.
- DORI's numbers differ between versions and the latest revision is withdrawn; treat exact figures as
  uncertain.
- Two claims surfaced in search summaries without an identified source paper and are not cited above:
  that models sort directions into "left" and "right" well while failing at angular estimation, and
  that a 2026 linear-probing study found object orientation recoverable from visual-encoder features
  (which would match BedBench's probe result for counting). Both need a source before use.
- FlipSet was read at search-snippet level only.

## 5. Automated metrics for comparing a render with reference art, and how well they track human judgement

### Takeaway

Low-level metrics (PSNR, SSIM, LPIPS) track human similarity judgement poorly; DINO-family and
DreamSim-style metrics track it much better; CLIP is unreliable for geometry; silhouette IoU is blind to
everything inside the outline. VLM judges correlate well with humans on ranking systems when used
pairwise with order swapping and multiple views, and are noisy on single absolute judgements.

### Cited Findings

- **Perceptual similarity against human two-alternative choices** (NIGHTS dataset, NeurIPS 2023): PSNR
  57.1%, SSIM 57.3%, LPIPS 70.7%, MAE 82.1%, CLIP ViT-B/32 83.1%, DISTS 86.0%, OpenCLIP 87.6%, DINO
  ViT-B/16 90.1%, DreamSim 96.2%. DreamSim "focuses heavily on foreground objects and semantic content",
  is sensitive to colour and layout, and is least affected by orientation (flipping the reference
  changes its decisions little); LPIPS-style metrics are dominated by low-level similarity such as
  background colour. — [DreamSim, arXiv 2306.09344](https://arxiv.org/html/2306.09344v3)
- **View similarity against human arena preference for code-generated 3D** (3DCodeBench, May 2026):
  SigLIP-2 view similarity had the strongest linear correlation with human Elo (Pearson r = 0.964);
  DINOv3 had the highest rank correlation (Spearman 0.972); executability was the weakest correlate.
  These are system-level correlations across models. The same paper notes the per-instance weakness: the
  metric "weights global appearance over fine geometry", so a real geometric fix can score as a loss. — [3DCodeBench](https://arxiv.org/html/2606.01057v1)
- **CLIP for 3D:** CLIP score reached a 0.074 Pearson correlation with human geometry ratings in DB-3DME
  (2,619 meshes with human ratings; search-snippet figure); render-CLIP agreed with a VLM judge at 0.48,
  "at chance", and a geometry-validity proxy at 0.62, in a June 2026 protocol paper; GPTEval3D (2024)
  measured CLIP at Kendall tau 0.282 on 3D plausibility against 0.641 for its GPT-4V judge. — [DB-3DME, arXiv 2606.10142](https://arxiv.org/abs/2606.10142); [arXiv 2606.18451](https://arxiv.org/html/2606.18451); [GPTEval3D](https://arxiv.org/html/2401.04092v2)
- **VLM judges against human experts** (GPTEval3D, CVPR 2024, GPT-4V, old): Kendall tau with human Elo:
  text-asset alignment 0.821, plausibility 0.641, texture-geometry coherency 0.564, texture details
  0.821, geometry details 0.795, average 0.710, against 0.568 to 0.671 for CLIP, aesthetic score and
  PickScore. Pairwise agreement with humans averaged 0.789. Stated failures: hallucination, bias toward
  image positions, a missed object-count mismatch, a missed severe plausibility problem. Expert
  annotators agreed with each other at Cohen's kappa above 0.53; about 53 general users reached about
  0.3. — [GPTEval3D, arXiv 2401.04092](https://arxiv.org/html/2401.04092v2)
- **VLM judges, newest models** (P3D-Bench, Oct 2026): visual judge against mean human ratings, r = 0.961
  and rho = 0.924 on image-to-3D, r = 0.951 and rho = 0.921 on assembly, on 10 cases per task. — [P3D-Bench](https://arxiv.org/html/2606.11152)
- **VLM judges on graphics edits** (BlenderGym, old): best VLM-human pairwise agreement 0.66 against 0.79
  between humans. — [BlenderGym](https://arxiv.org/html/2504.01786v1)
- **Two open VLM judges against each other** (June 2026): agreement 0.83 on 120 pairs, Cohen's kappa 0.66;
  about 26% of raw verdicts flip with presentation order; no human check was run. — [arXiv 2606.18451](https://arxiv.org/html/2606.18451)
- **VLM judges for motion** (2025): Gemini 2.5 Pro against human whole-body animation scores, Pearson
  0.585, Spearman 0.597; human inter-annotator kappa 0.531; body-part agreement with human majority
  "below 0.8". — [arXiv 2505.21531](https://arxiv.org/html/2505.21531v2)
- **Viewpoint sensitivity of VLM scores** (SceneCritic, Apr 2026; authors' argument): LLM and VLM judges
  that score rendered views are sensitive to viewpoint, prompt phrasing and hallucination; a symbolic
  evaluator aligned "substantially better" with human judgement for indoor layouts, while image-based
  VLM refinement was still the most effective critic for semantic and orientation correction. — [SceneCritic, arXiv 2604.13035](https://arxiv.org/abs/2604.13035)
- **Silhouette IoU** (practitioner measurement, 2026): "a model with its face deleted scored the same
  0.8803 as the finished face"; the skill therefore requires an interior difference measured inside the
  silhouette on every visual pass and per-feature crops for small features. — [img2threejs SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)
- **Metrics in use in the papers above:** photometric loss, negated CLIP and Chamfer distance
  (BlenderGym); SigLIP-2, DINOv3, Chamfer, Uni3D (3DCodeBench); IoU, Chamfer, F1 (CAD papers); CLIP, DINO
  and LPIPS between input and matched rendered views (UMI3D, 2026). — [BlenderGym](https://arxiv.org/html/2504.01786v1); [3DCodeBench](https://arxiv.org/html/2606.01057v1); [UMI3D, arXiv 2607.24298](https://arxiv.org/pdf/2607.24298)

### Inferences

- Automated similarity metrics are reliable for ranking many outputs or systems and unreliable for
  deciding whether one specific render now looks more like the concept art than the previous one. The
  3DCodeBench self-critique result is a direct example: a metric with r = 0.964 at system level scored
  per-instance geometric fixes as losses.
- A practical stack for this project, in order of evidential support: silhouette IoU as a gate for gross
  shape (necessary, far from sufficient); a DINO-family or DreamSim distance on matched views as a
  regression alarm; per-feature crops for identity features; a pairwise VLM judgement with both orders
  for "which of these two is closer to the reference"; the user's eye as the decision.
- DreamSim's insensitivity to orientation and flips means it will not catch a mirrored or mis-posed
  model. Pose and facing need their own check.
- No metric here was validated on stylized game characters against concept renders. The user's earlier
  rejection of silhouette-only matching agrees with the one practitioner measurement found.

### Gaps

- No study was found that correlates silhouette IoU, DINO, DreamSim or LPIPS with human likeness ratings
  for stylized characters or for render-versus-concept-art comparison specifically.
- DB-3DME's full correlation tables and its VLM baselines were not retrieved; only the CLIP figure from a
  search snippet.
- Gen3DEval, 3DGen-Bench and T3Bench were seen at snippet level only (T3Bench snippet: CLIP similarity
  Kendall tau about 0.50 against 0.70 for GPT-4 alignment scoring).

## 6. How practitioners and labs structure human review in the loop for 3D and animation work

### Takeaway

Published guidance is thin and mostly opinion, but it agrees: the human should approve cheap, coarse
stages before expensive ones, judge what machines judge worst (likeness, appeal, timing feel), give
feedback one issue group at a time in the system's own vocabulary, and calibrate the automated critic
from their own judgements instead of trusting it.

### Cited Findings

- **Approve blocking before polish (animation studio practice, opinion):** Blender Studio's artist guide
  says a first pass contains "a rough version of the animation performance in order to get feedback
  quickly from the director"; Animation Mentor advises putting in "only as much information as necessary
  to get approval, which will allow you to make changes quickly"; a pipeline handbook says to move on
  "only after your blocking is approved"; Meta's animation design guide notes that changes after polish
  are costly. One practitioner fixes two review rounds per stage: round one open, round two restricted
  to polishing what round one produced. — [Blender Studio artist guide](https://studio.blender.org/tools/artist-guide/shot-production/animation); [Animation Mentor](https://www.animationmentor.com/?p=4093); [pipeline handbook](https://remote-handbook.voronezh.studio/en/docs/pipeline/stage-work); [Meta animation guide](https://developers.meta.com/horizon/design/animation/); [Stage32 thread](https://www.stage32.com/lounge/animation/How-Do-You-Break-Up-Revisions-for-Full-Animation-Projects)
- **Staged passes with a gate each (agent-skill practice, 2026):** img2threejs builds in order (blockout,
  structure, form, material, lighting, interaction, optimisation), "never one-shot a mesh", with one
  decision per pass: continue, refine-spec, refine-code, request-input or stop. Mixing correction groups
  in one loop "makes it impossible to tell which change helped". "This cannot reach the requested
  fidelity from this image" is an allowed outcome. — [img2threejs SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)
- **Which human edits are cheap and which are expensive (measured, LL3M, 2025 models):** each user edit
  took about 38 seconds; about 59% of example edits needed one instruction; material and add-element
  edits usually needed one; spatial-placement edits often needed 3 to 4. User prompts were applied as
  localised code changes, and users could also adjust exposed parameters directly. — [LL3M](https://arxiv.org/html/2508.08228v1)
- **Humans can be ignored (2026):** in the Planner-Actor-Critic system, human directives mid-run improved
  controllability and helped escape local optima, and "can be constrained or ignored by agents". — [arXiv 2601.05016](https://arxiv.org/html/2601.05016v1)
- **Human calibrates the critic (Anthropic, 24 Mar 2026):** the author aligned the evaluator with
  few-shot examples carrying detailed score breakdowns, then repeatedly read evaluator logs, found where
  its judgement diverged from theirs, and updated the QA prompt over several rounds. Criteria were
  weighted toward what the model does badly by default (design quality, originality) and away from what
  it already does well (craft, functionality). — [Anthropic, Harness design](https://www.anthropic.com/engineering/harness-design-long-running-apps)
- **Human defines done and stop rules (practitioner, opinion):** in one write-up of a Claude-built
  walkable Three.js scene run with a critic loop, the author supplied the brief and stop rules; the
  critic caught concrete rendering bugs such as inverted winding and premultiplied-alpha outlines
  (search-snippet level, member-only article). — [Level Up Coding](https://levelup.gitconnected.com/how-i-get-claude-to-build-photoreal-3d-worlds-in-the-browser-bfcea51b7b38)
- **Tooling before requests (practitioner, 13 Mar 2026):** Dave Snider reports manual screenshot feedback
  took "HOURS of back and forth" and that he now builds capture and data-dump tooling first so that he
  and the agent share a vocabulary: "Screenshot loops are a great way to build that language." — [Dave Snider](https://www.davesnider.com/posts/claude-3d)
- **Ask for evidence, and scope reviewers (Anthropic Claude Code docs, 2026):** "ask Claude for evidence:
  the command it ran and its output, or the screenshot"; "A reviewer that's asked to find problems will
  always find something. If you fix every finding, you end up with extra abstraction layers". — [Claude Code best practices](https://code.claude.com/docs/en/best-practices.md)
- **Human raters disagree too:** expert annotators of 3D assets reached Cohen's kappa above 0.53 and lay
  users about 0.3 (GPTEval3D); human agreement on animation quality was kappa 0.531; human-to-human
  agreement on graphics edits was 0.79 pairwise. — [GPTEval3D](https://arxiv.org/html/2401.04092v2); [arXiv 2505.21531](https://arxiv.org/html/2505.21531v2); [BlenderGym](https://arxiv.org/html/2504.01786v1)

### Inferences

- This project's order of work (skeleton poses reviewed and approved by the user before any 3D
  modelling) is the same gate structure as blocking-before-polish and the staged passes above. The
  sources support extending it one level down: approve a proportion blockout of each model against the
  concept render before materials and detail.
- Feedback in words is efficient for materials, colours and adding parts, and inefficient for spatial
  placement (LL3M). For placement and proportion, feedback that names a part and a measurable change in
  the rig's or model's own terms (bone, axis, ratio, frame number) should need fewer rounds than
  free-form description; this is consistent with the tooling-first reports but is not measured anywhere.
- Each note the user gives on likeness is also calibration data for an automated critic. Anthropic's
  account suggests collecting accepted and rejected examples with reasons and feeding them to the critic
  as few-shot examples.

### Gaps

- No controlled study was found comparing feedback modalities to a 3D agent (text, draw-over, annotated
  screenshot, direct parameter edit) or comparing review timing. Imagin3D (IEEE TVCG 2026, 15-participant
  study on structured feedback) was surfaced but not read.
- No published account was found from a game studio or lab describing human review of agent-built
  skeletal animation specifically.
- Animation-studio guidance comes from blogs, course sites and vendor pages, not formal standards.

## 7. Vendor recommendations for visual and frontend work that carry over to 3D

### Takeaway

Anthropic and OpenAI give the same core advice: give the agent a visual target, give it a tool to look
at its own output, tell it to compare against the target and show evidence, and use a separate,
fresh-context reviewer for subjective quality. Both also say to keep harnesses simple and remove parts
as models improve. Google's guidance on this was not retrieved.

### Cited Findings

Anthropic

- Claude Code best practices (current Nov 2026): "Give Claude something it can run that comes back pass
  or fail. Once it has that, it can keep going on its own and you don't have to watch." Listed checks
  include "A script that diffs output against a fixture" and "A browser screenshot next to the mockup".
  Prompts can include "An image: paste the screenshot of the design or the error". Strictness ranges
  from an instruction in the prompt, to a goal checked by a separate model each turn, to a Stop hook
  enforced by the harness, to review "in a fresh subagent that never saw your conversation. It isn't
  swayed by the reasoning that produced the code." On delegation: "Handing the same task to a subagent
  doesn't make the answer any better. A fresh reviewer does help, because it hasn't seen your
  reasoning". — [Claude Code best practices](https://code.claude.com/docs/en/best-practices.md)
- Anthropic course material: state a quantifiable target such as "the screenshot matches the attached
  mock"; implement, screenshot, compare, adjust; "Two or three rounds is normal". — [Anthropic Academy, Give Claude a feedback loop](https://academy.claude.com/courses/ai-native-sdlc-playbook/give-claude-a-feedback-loop)
- Harness design for long-running application development (24 Mar 2026; Opus 4.5 and 4.6, Sonnet 4.5):
  planner, generator, evaluator, inspired by GANs. The evaluator used Playwright MCP on the live page,
  took screenshots, scored four criteria (design quality, originality, craft, functionality) and wrote a
  critique; 5 to 15 iterations per generation; runs up to four hours. Later models allowed removing
  context resets (Opus 4.5) and the sprint structure (Opus 4.6); planner and evaluator were kept.
  Recommendations: read traces on realistic problems and tune; re-examine the harness with each new
  model and "strip pieces that are no longer load-bearing"; "find the simplest solution possible, and
  only increase complexity when needed". — [Anthropic, Harness design](https://www.anthropic.com/engineering/harness-design-long-running-apps)
- Effective harnesses for long-running agents (26 Nov 2025; Opus 4.5, Claude Agent SDK): observed failure
  "Claude's tendency to mark a feature as complete without proper testing"; "Claude mostly did well at
  verifying features end-to-end once explicitly prompted to use browser automation tools"; a blind spot
  remained where the tool could not see (browser-native alert modals), and features relying on it were
  buggier. Structure: an initializer session, then coding sessions that make incremental progress and
  leave a progress file; a feature list of over 200 items all initially marked failing; "It is
  unacceptable to remove or edit tests". Open question in the post: whether one general agent or
  specialised agents (for example a QA agent) work best. — [Anthropic, Effective harnesses](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents)
- Vision documentation: place images before text; label multiple images ("Image 1:", "Image 2:") so they
  can be referred to by name; pre-resize images to control what the model sees. — [Anthropic vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)

OpenAI

- Codex frontend use case (undated page, current Nov 2026): supply "multiple states such as desktop and
  mobile layouts"; references need only be clear enough to show hierarchy, spacing and direction; "Ask
  Codex to compare the implementation back to the screenshots, not just whether the page builds"; use
  the Playwright skill to open the app in a real browser; "For complex layouts, interactions, or
  animation-heavy UI, expect a few rounds of adjustment." — [OpenAI Codex, frontend designs](https://learn.chatgpt.com/use-cases/frontend-designs)
- Designing delightful frontends with GPT-5.4 (2026): "Reference screenshots or mood boards help the
  model infer layout rhythm, typography scale"; "instruct the model to first generate a mood board or
  several visual options before selecting the final assets"; "Providing a Playwright tool or skill
  significantly improves the likelihood" of polished, complete interfaces, and the model can check that
  the result "matches the reference UI if provided"; "low and medium reasoning levels often lead to
  stronger front-end results"; "When prompts are underspecified, models often fall back to
  high-frequency patterns from the training data." — [OpenAI developer blog](https://developers.openai.com/blog/designing-delightful-frontends-with-gpt-5-4)

Google

- Google's Gemini 3 Pro launch material describes it as "our strongest spatial understanding model so
  far" and points to a developer guide and a prompting guide; those guides were not retrieved. — [Google, Gemini 3 Pro vision](https://blog.google/technology/developers/gemini-3-pro-vision/)

Related measurements that bear on the vendor advice

- Higher reasoning effort did not improve CAD results monotonically (GPT-5.5, GPT-5.4, Opus 4.7 at
  different effort levels, May 2026), and 3DCodeBench found each model family's best thinking level
  differed (high for Gemini and GPT-5.5, medium for GPT-5.4, low for Claude). — [arXiv 2605.17448](https://arxiv.org/html/2605.17448); [3DCodeBench](https://arxiv.org/html/2606.01057v1)
- Harness choice changed results for the same model (GPT-5.5 high: 13.9% in OpenCode against 8.3% in
  Codex on one task set). — [arXiv 2605.17448](https://arxiv.org/html/2605.17448)

### Inferences

- The carry-over to 3D is direct for four items: a reference image in the prompt, a screenshot tool the
  agent can run without asking (this project's `scripts/model-shot.ts` is that tool), an explicit
  instruction to compare against the reference and return the screenshot as evidence, and a
  fresh-context reviewer that sees only reference and render.
- Vendor guidance assumes the model can see the difference between screenshot and mock. Section 4 shows
  this is the weak step for spatial and proportion differences, so vendor advice needs the numeric and
  difference-image additions for 3D likeness work.
- "Two or three rounds is normal" (Anthropic) and "expect a few rounds" (OpenAI) match the academic
  finding that gains concentrate in the first one to three iterations.
- A full planner-generator-evaluator harness cost about 22 times a solo run in Anthropic's one direct
  comparison ($200 against $9, Opus 4.5). For single props and characters reviewed by one person, a single agent with a screenshot
  loop plus one independent review pass is the configuration the evidence supports; a multi-hour
  multi-agent harness is supported only for work at the edge of what the model does alone.

### Gaps

- Google DeepMind's Gemini 3 prompting guide and any Google guidance on screenshot verification or 3D
  generation were not retrieved.
- No vendor document was found that addresses 3D modelling or animation by coding agents specifically.
- Anthropic's "Claude prompting best practices" frontend section and OpenAI's current frontend prompt
  block (targets GPT-5.5) were not read.
- The Anthropic Academy quote was seen at search-snippet level.

## 8. Animation: LLMs and agents generating or correcting skeletal poses and motion

### Takeaway

LLMs plan motion well at the level of "what the body does" and place individual limbs badly: in the
main study, arms were judged good in about 13 to 14% of generated animations and legs in 17 to 26%,
against 74 to 77% for human-annotated poses run through the same pipeline. Pose estimators trained on
photographs degrade on drawn characters, and no source measures any method on sprites or stick figures.

### Cited Findings

- **"How Much Do Large Language Models Know about Human Motion?"** (EMNLP 2025 Findings; Claude 3.5
  Sonnet, GPT-4o, GPT-4o-mini, GPT-3.5-turbo, Llama-3.1-70B; old models; 20 motion instructions). The
  LLM plans a movement in steps, picks a position for each body part from a predefined set, and the
  choices are mapped to SMPL joint rotations with linear interpolation.
  - High-level plan quality (5-point, human): GPT-4o 4.68, Claude 3.5 Sonnet 4.57.
  - Body-part position accuracy against annotated oracle: Claude 3.5 Sonnet 73.52%, GPT-4o 70.87% with
    hierarchical prompting; asking for all parts at once was lower (70.75%, 67.49%).
  - Whole-animation score (5-point, human): Claude 3.5 Sonnet 3.29, GPT-4o 3.13, oracle annotation 4.57.
  - Body-part quality, share judged good, LLM average versus oracle: head 59.4% vs 89.6%; torso 51.3% vs
    80.3%; left arm 12.8% vs 74.0%; right arm 14.3% vs 76.3%; left leg 25.8% vs 76.6%; right leg 16.7%
    vs 76.1%.
  - Findings: "LLMs are strong at interpreting high-level body movements but struggle with precise body
    part positioning"; accuracy falls as a part has more possible positions (upper arm lowest) and as
    steps and body parts increase; timing comes out "primarily in whole and half seconds"; "poor
    comprehension of joint rotations, including directional recognition and quantity"; root motion
    values unreasonable; errors accumulate so that a run with 0.9688 part accuracy can still be a failed
    motion; LLMs "consistently fail" on precise spatial targets such as picking up an object by the
    foot. Decomposing the query helps. The authors propose LLMs for planning and specialised motion
    models for execution.
  — [arXiv 2505.21531](https://arxiv.org/html/2505.21531v2)
- **Multimodal LLMs fine-tuned to output pose** (ChatPose, CVPR 2024): fine-tunes a multimodal LLM to emit
  SMPL pose parameters from text or images; authors state "the metric accuracy on these classical tasks
  does not yet match that of specialized methods". A November 2026 paper reports PA-MPJPE of 108.5 mm for
  the best LLM-based text-to-pose generator against 76.1 mm for its dedicated model and 151.4 mm for a
  PoseScript VAE (search-snippet level). — [ChatPose, arXiv 2311.18836](https://arxiv.org/html/2311.18836v2); [PoseRieFlow, arXiv 2611.09692](https://arxiv.org/pdf/2611.09692)
- **General VLMs estimating pose from an image:** a 2025 evaluation found GPT-4o could sketch approximate
  body structure with results varying widely across images, lacking precise keypoint localisation
  (old model; search-snippet level). An ICCV 2025 paper reports that asking a VLM directly whether
  keypoints are correct is unreliable. — [arXiv 2505.05501](https://arxiv.org/pdf/2505.05501); [KPAScore supplement, ICCV 2025](https://openaccess.thecvf.com/content/ICCV2025/supplemental/Wang_Towards_Annotation-Free_Evaluation_ICCV_2025_supplemental.pdf)
- **Pose estimation on drawn characters:** standard pose models "generalize poorly" from photographs to
  out-of-domain figures such as anime characters (SDPose, 2025); a transfer-learned detector for
  illustrated characters beat prior illustration work by 10 to 20% on PDJ@20 and its authors note
  cartoons and caricatures are a separate, more abstract case (WACV 2022); VLPose reports +2.26% on
  HumanArt. — [SDPose, arXiv 2509.24980](https://arxiv.org/html/2509.24980v1); [Chen and Zwicker, arXiv 2108.01819](https://ar5iv.labs.arxiv.org/html/2108.01819); [VLPose, arXiv 2402.14456](https://www.arxiv.org/pdf/2402.14456)
- **2D drawings to 3D poses:** stick figures suit 2D-to-3D posing because their structure is close to a
  skeleton, and they are ambiguous about symmetry and twist (2022). The classic approach enumerates the
  possible 3D configurations of a 2D drawing, applies constraints and lets the user choose from a short
  list (Davis et al., 2003). Sketch2Motion (May 2026) optimises a skeleton under a text-to-video
  diffusion prior with smoothness, topology and contact constraints; no numbers in the abstract. — [Mouajjah and Plessiet 2022](https://www.scitepress.org/Papers/2022/107820/107820.pdf); [Davis et al. 2003](https://grail.cs.washington.edu/wp-content/uploads/2015/08/davis-2003-asi.pdf); [Sketch2Motion, arXiv 2605.28394](https://arxiv.org/abs/2605.28394)
- **Text-to-motion models:** T2MBench (AACL 2026; 1,025 prompts, 14 models) finds "substantial gaps" in
  following diverse instructions while keeping motion plausible and finely controlled. — [T2MBench](https://aclanthology.org/2026.aacl-long.75.pdf)
- **Agents that animate with a visual loop:** ArtiMo (Aug 2026) renders animations into compact keyframes
  and motion cues for a VLM to diagnose, under explicit kinematic constraints; Cutscene Agent (Apr 2026)
  selects and times library animations and does not author keyframes; OmniManim (May 2026) names spatial
  layout failure as "a fundamental bottleneck in LLM-based animation code generation" and uses render
  feedback. — [ArtiMo](https://arxiv.org/abs/2608.20699); [Cutscene Agent](https://arxiv.org/html/2604.25318v1); [OmniManim, arXiv 2605.15585](https://arxiv.org/pdf/2605.15585)
- **Practitioner rules for rigs (2026, opinion):** in the img2threejs skill, left/right is a reflection:
  "negate the lateral axis and nothing else", with triangle winding corrected after mirroring; animated
  rigs need their own gates because "a clip that exists is not a clip that plays"; image-to-mesh outputs
  have no skeleton and are not animation-ready. — [img2threejs SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)

### Inferences

- The published evidence supports this project's existing decision to put a human-validated skeleton
  pose per original frame between the 2D art and the 3D model. Agents asked to produce limb placement
  directly got arms right about one time in seven in the only controlled study (old models), and the
  depth and twist of a 2D pose are ambiguous by construction.
- Divide the work the way the motion study suggests: the agent proposes poses and applies corrections
  expressed in words; correctness of in-plane joint positions is checked numerically against the sprite
  (projected joint positions, limb lengths, silhouette overlap per frame); the human decides the
  ambiguous dimensions (which limb is in front, twist, depth) and the feel.
- Off-the-shelf pose estimators are unlikely to work on stick-figure and cartoon sprites without
  adaptation, and VLM keypoint output is approximate. For the stickman, whose sprite is nearly a
  skeleton already, classical image processing on the sprite (limb segments, endpoints) is a more
  promising tool than a learned estimator; no source tested this.
- Because hit frames are fixed to original frame numbers, per-frame pose checks are discrete and
  enumerable. That suits scripted checks far better than the open-ended motion-quality judgement that
  VLM judges handle at only about 0.59 correlation with humans.
- Mirroring for facing-left should be done in code as a reflection of the lateral axis, never by asking
  the model to produce a left-facing pose (see perspective-taking results in section 4).

### Gaps

- No study was found on LLM or agent accuracy at extracting skeletal poses from 2D sprites or pixel art,
  or on converting frame-by-frame sprite animation into 3D skeletal keyframes.
- The motion-knowledge study uses 2024 models and 20 instructions; no rerun with 2026 models was found,
  so current accuracy on limb placement is unmeasured.
- No measurement was found of agents correcting an existing pose from verbal feedback (rounds needed,
  error rate), which is this project's review workflow.
- ArtiMo's and Sketch2Motion's quantitative results, FreeMotion (arXiv 2406.10740) and Motion-Agent-style
  systems were not read.
- No evidence was found on agent-driven rigging and skin weighting quality for code-built Three.js
  characters.
