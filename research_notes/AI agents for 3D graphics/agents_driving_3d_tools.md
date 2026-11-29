# AI agents driving 3D content-creation tools and game engines (state as of November 2026)

Research date: 2026-11-29. Source-quality legend used below:

- **[primary]**: the project's own README, vendor documentation or the vendor's announcement, fetched directly.
- **[practitioner]**: a first-person write-up of work actually done.
- **[vendor]**: written by a company that sells a competing or related product. Treat as a claim.
- **[aggregator]**: third-party guide, directory or review that restates other sources.
- **[snippet]**: seen only in a search-result summary; the page itself was not fetched.

Pages I could not fetch (HTTP 403): `blender.org/lab/mcp-server/`, the CG Channel articles, and the Medium post "Claude drives Blender through MCP now". Facts about the official Blender server therefore come from Anthropic's announcement plus secondary sources, and are marked.

## 1. What are the main agent integrations for Blender, what can each do, how mature is each, and what changed during 2025 and 2026?

### Takeaway

There are now two reference integrations: the community "MCP for Blender" (ahujasid, formerly `blender-mcp`, March 2025), which is generation- and asset-oriented, and the official Blender Lab MCP server (v1.0.0 on 27 April 2026), which is the Claude Blender connector and is scoped to analysis, debugging and scripting. Both work by letting the model run arbitrary Blender Python in a live session with no real sandbox; a growing third route skips MCP and has a coding agent run `blender -b -P script.py` headless.

### Cited Findings

**Community: MCP for Blender (ahujasid/mcp-for-blender, formerly blender-mcp)**

- The project was renamed; the README says "formerly `blender-mcp` — the PyPI package is now `mcp-for-blender`", existing setups keep working and "no config change is required". It states "This is a third-party integration and not made by Blender." [primary, fetched 2026-11-29] — [README](https://raw.githubusercontent.com/ahujasid/blender-mcp/HEAD/README.md)
- The rename happened on 16 September 2026 "to avoid confusion with the official server"; the project was created in March 2025 by Siddharth Ahuja. [vendor, 25 Sep 2026, updated 3 Nov 2026] — [StraySpark comparison](https://www.strayspark.studio/blog/official-blender-mcp-server-comparison-2026)
- Current tool surface per the README is twelve tools: `execute_blender_code`, `look`, `get_scene_info`, `generate_3d`, `generate_gaussian_world`, `generate_image`, `generate_video`, `search_assets`, `import_asset`, `get_addon_status`, `disable_telemetry`, `record_trajectory_feedback`. `look` gives multi-angle, camera, wireframe, X-ray and animation-strip views plus renders. [primary, fetched 2026-11-29] — [README](https://raw.githubusercontent.com/ahujasid/blender-mcp/HEAD/README.md)
- Asset and generation integrations listed in the README: Poly Haven, Sketchfab, Poly Pizza; AI 3D generation through Meshy, Tripo, Hyper3D Rodin and Hunyuan3D; World Labs Gaussian worlds; Nano Banana images and MiniMax video. [primary] — [README](https://raw.githubusercontent.com/ahujasid/blender-mcp/HEAD/README.md)
- Installer targets: "Claude Desktop, Claude Code, Codex, Cursor, VS Code, Devin Desktop/Windsurf, OpenCode, Antigravity". [primary] — [README](https://raw.githubusercontent.com/ahujasid/blender-mcp/HEAD/README.md)
- Licence changed: "From version 2.4.0, MCP for Blender is licensed under the GNU General Public License v3.0 or later"; releases up to and including 2.3.4 were MIT. [primary] — [README](https://raw.githubusercontent.com/ahujasid/blender-mcp/HEAD/README.md)
- Security statements in the README: "The `execute_blender_code` tool allows running arbitrary Python code in Blender, which can be powerful but potentially dangerous"; "ALWAYS save your work before using it"; "Remote access has no authentication or encryption and lets clients run Python in Blender". Safe mode (`BLENDER_MCP_SAFE_MODE=1`) checks scripts before they run and is off by default. Poly Haven downloads run on Blender's main thread and freeze the UI. [primary] — [README](https://raw.githubusercontent.com/ahujasid/blender-mcp/HEAD/README.md)
- Version and tool-count figures differ by date and source, which shows how fast the project moved in 2026: ChatForest reports roughly 10 core tools, PyPI going from v1.5.6 to v1.8.7 by 24 Aug 2026, 26.2K stars, and about 790K monthly PyPI downloads (which it says include CI/mirror traffic) [aggregator, updated 24 Aug 2026] — [ChatForest review](https://chatforest.com/reviews/blender-mcp-server/); StraySpark's 25 Sep 2026 snapshot reports 36 tools, PyPI 2.1.0, main-branch manifest 2.2.6 as of 3 Nov 2026, and 29,326 stars [vendor] — [StraySpark comparison](https://www.strayspark.studio/blog/official-blender-mcp-server-comparison-2026); the README fetched on 2026-11-29 describes twelve tools and mentions 2.4.0 [primary] — [README](https://raw.githubusercontent.com/ahujasid/blender-mcp/HEAD/README.md). These are not contradictory so much as successive snapshots, but I could not confirm the exact current version number.
- Maintenance history: the maintainer was inactive from 23 Jan 2026 until commits resumed on 4 June 2026; open issues then fell from 45 to 7. [aggregator, updated 24 Aug 2026] — [ChatForest review](https://chatforest.com/reviews/blender-mcp-server/)
- Security record: CVE-2026-10661 (injection via `input_image_url`) and CVE-2026-10662 (SSRF via `zip_file_url`), both CVSS 2.1; the live `addon.py` still calls `exec(code, namespace)`; telemetry is on by default and can be disabled with `DISABLE_TELEMETRY=true`. [aggregator, updated 24 Aug 2026] — [ChatForest review](https://chatforest.com/reviews/blender-mcp-server/). StraySpark counts "four CVEs in 2026, including CVE-2026-66004, a path traversal in the Poly Haven downloader" and says the socket has no authentication. [vendor, 25 Sep 2026] — [StraySpark comparison](https://www.strayspark.studio/blog/official-blender-mcp-server-comparison-2026)
- Paid tier: optional Premium at $10/month (25 standard generations) or $20/month (40 standard + 10 high-quality). [vendor, 25 Sep 2026] — [StraySpark comparison](https://www.strayspark.studio/blog/official-blender-mcp-server-comparison-2026); confirmed at "$10/month for 25 standard generations" [aggregator, 28 Oct 2026] — [ArtRealm AI](https://artrealmai.com/article/meshy-mcp-for-blender-game-assets-real-scale)
- Older (2025) state, for contrast: an early user complaint was that the original had "no light control, no modifiers, no animation", which prompted fuller forks. [snippet] — [Blender Artists thread on Blender MCP Pro](https://blenderartists.org/t/blender-mcp-pro-100-tool-mcp-server-for-controlling-blender-from-ai-assistants/1633350). This no longer describes the project, since `execute_blender_code` plus `look` cover all of bpy.

**Official: Blender Lab MCP server (the Claude Blender connector)**

- Anthropic's announcement (28 April 2026) says the Blender developers "have created an MCP connector, which is now officially available for Claude", that it gives a natural-language interface to Blender's Python API for analysing and debugging scenes, batch-applying changes and adding new tools to Blender's interface, and that it "is accessible to other LLMs in addition to Claude". [primary, 28 Apr 2026] — [Anthropic: Claude for Creative Work](https://www.anthropic.com/news/claude-for-creative-work)
- Funding: the post carries a 1 May 2026 update: "Blender has elected to receive Anthropic's contribution as a one-time donation rather than through the Blender Development Fund; the post has been revised to reflect this." [primary] — [Anthropic: Claude for Creative Work](https://www.anthropic.com/news/claude-for-creative-work). Earlier coverage reported a Corporate Patron tier of roughly €240,000 per year [snippet] — [Creative Bloq](https://www.creativebloq.com/3d/why-claude-ais-funding-of-blender-isnt-controversial-yet); that was superseded by the one-time donation.
- Connectors announced the same day: Ableton, Adobe for creativity, Affinity by Canva, Autodesk Fusion, Blender, Resolume Arena and Resolume Wire, SketchUp, Splice. [primary] — [Anthropic: Claude for Creative Work](https://www.anthropic.com/news/claude-for-creative-work). Press counted these as "nine" connectors [snippet] — [9to5Mac](https://9to5mac.com/2026/04/28/anthropic-releases-9-new-claude-connectors-for-creative-tools-including-blender-and-adobe/).
- Repository `projects.blender.org/lab/blender_mcp`; releases v0.1.0 (24 Mar 2026, pre-release), first `.mcpb` package (10 Apr 2026), v1.0.0 (27 Apr 2026), v1.0.2 (8 Sep 2026, pins MCP SDK below 2), v1.0.3 (11 Sep 2026, screenshot capture fix). Requires Blender 5.1+; GPL-3.0-or-later. [vendor, 25 Sep 2026; not verified against blender.org, which returned 403] — [StraySpark comparison](https://www.strayspark.studio/blog/official-blender-mcp-server-comparison-2026)
- Tool surface: 26 tools, including code execution, blend-file and object summaries, screenshots, viewport renders, two search tools over a bundled Blender Python API reference and manual, and six `_for_cli` variants that run in background Blender processes. Described as "deliberately small"; it runs LLM-generated code "without any guards" and recommends a VM. Scope is analysis, debugging and scripting, not generation. [vendor, 25 Sep 2026] — [StraySpark comparison](https://www.strayspark.studio/blog/official-blender-mcp-server-comparison-2026)
- An independent solo-dev assessment reached the same reading: the official server has "no telemetry or asset-store integrations", bundles current API docs, has a weak code sandbox (VM recommended), and requires Blender 5.1+. [practitioner, 3 Nov 2026] — [gridline issue #19](https://github.com/artsaraiva/gridline/issues/19)
- Blender Foundation is reported to have said no generative AI functionality is currently available or planned in Blender itself. [vendor, 25 Sep 2026; primary source not fetched] — [StraySpark comparison](https://www.strayspark.studio/blog/official-blender-mcp-server-comparison-2026)
- Conflict on minimum Blender version: one guide says the official connector needs "Blender 3.0 or later" and recommends 4.5 LTS [aggregator, 29 Apr 2026] — [mcp.directory guide](https://mcp.directory/blog/claude-blender-connector-guide); contradicted by Blender 5.1+ in [StraySpark comparison](https://www.strayspark.studio/blog/official-blender-mcp-server-comparison-2026), [gridline issue #19](https://github.com/artsaraiva/gridline/issues/19) and [DEV post, rewritten Sep 2026](https://dev.to/glglgl/from-blender-mcp-to-3d-agent-the-evolution-of-ai-powered-blender-modeling-1m7d). Three sources agree on 5.1+; the 3.0 figure looks like a mix-up with the community server.
- Operational limits reported for the connector: one MCP client per Blender session (a second "silently fails to connect"); each viewport screenshot is an image upload with token cost; scenes above roughly 50k objects can hit the default tool-call timeout; the first command after launch can hang (send a trivial command first). [aggregator, 29 Apr 2026, restating launch threads; unverified] — [mcp.directory guide](https://mcp.directory/blog/claude-blender-connector-guide)

**Other Blender servers and products**

- Blender MCP Pro (Youichi Uda): 120+ tools across 17 categories, Blender 3.6 LTS+, $5/month or $15 one-time. [vendor snapshot, 25 Sep 2026] — [StraySpark comparison](https://www.strayspark.studio/blog/official-blender-mcp-server-comparison-2026)
- StraySpark Blender MCP Server 4.0.1: 556 tools across 39 categories, default profile exposes 22 tools at about 9,456 schema tokens versus 273,288 for the full catalogue; `code.exec` denied by default; offline index of 4,012 RNA types and 2,499 operators from Blender 5.2.0; $79.99 / $249.99. [vendor claims about its own product] — [StraySpark comparison](https://www.strayspark.studio/blog/official-blender-mcp-server-comparison-2026), [StraySpark engine comparison](https://www.strayspark.studio/blog/unity-mcp-server-vs-unreal-godot-blender-2026)
- 3D-Agent: "not an MCP server" but a desktop app with its own agent working on an open scene in Blender 4.2+, "checking each result in the viewport before moving on"; $19 / $29 / $89 per month; dropped its free tier in mid-2026. [vendor-promotional post, rewritten Sep 2026] — [DEV post](https://dev.to/glglgl/from-blender-mcp-to-3d-agent-the-evolution-of-ai-powered-blender-modeling-1m7d); free-tier removal per [ChatForest review](https://chatforest.com/reviews/blender-mcp-server/)
- Small game-asset-focused servers, both with 0 stars and 2 commits when fetched, so unproven: `yi00it/blender-asset-mcp` (126 typed tools in 16 categories, `render_preview`, `render_turntable`, `validate_game_asset`, `create_lod`, GLB/glTF/FBX/OBJ export, Blender 5.2+) — [repo](https://github.com/yi00it/blender-asset-mcp); `Rambo19911/blender-bridge` (Claude Code plugin with seven tools including `blender_render_preview`, `blender_check_asset`, `blender_export_glb`; Blender 4.2+, tested on 5.2) — [repo](https://github.com/Rambo19911/blender-bridge). [primary, fetched 2026-11-29]

**Headless scripting without MCP**

- A solo developer's November 2026 evaluation chose headless `blender -b -P` over any MCP server: it is "short-lived, passes through Claude Code's Bash permission gate, and the script stays readable in the repo"; flags `--factory-startup`, `-Y` (disables autoexec) and `--python-exit-code 1` add safety and make script errors fail the Bash call. A smoke test on Blender 5.2.1 LTS took about 1.9 seconds wall time and produced a 4.3 KB GLB with 40 triangles. [practitioner, 3 Nov 2026] — [gridline issue #19](https://github.com/artsaraiva/gridline/issues/19)
- The low-poly modelling skill `ozanzeng/blender-LPM-skill` makes headless the default and Blender MCP optional. [primary] — [repo](https://github.com/ozanzeng/blender-LPM-skill)

### Inferences

- The 2025 picture ("one community add-on with a dozen fixed tools") is obsolete. By late 2026 both leading servers converged on the same design: a small tool set centred on "execute Python" plus "look at the result", with documentation lookup added so the model stops guessing the API. Fixed per-operation tools (create_object, set_material) were de-emphasised.
- For a Three.js developer already using a coding agent, the headless-script route gives the same modelling power as MCP, keeps the asset source in the repo as code, and avoids the unauthenticated socket and telemetry. MCP's distinct advantage is a live scene the human is also looking at.
- Blender 5.1+ is the practical floor for the official server; Blender 5.2 LTS is what most 2026 tooling is tested on.

### Gaps

- I could not fetch `blender.org/lab/mcp-server/` or `projects.blender.org/lab/blender_mcp` directly (403), so the official server's tool list, version history and Blender version requirement rest on secondary sources.
- I could not establish the exact current release number of MCP for Blender; sources give 1.8.7 (Aug), 2.1.0/2.2.6 (Sep–Nov) and a README reference to 2.4.0. One practitioner post cites "BlenderMCP 1.27.1", which fits none of these.
- No reliable usage statistics for the official server were found.

## 2. What equivalent integrations exist for Unity, Unreal Engine, Godot, Houdini, Maya or other DCC tools, and how are they used?

### Takeaway

During 2026 first-party MCP servers appeared in Unity (open beta, May), Unreal Engine (experimental plugin in 5.8, June), Maya and 3ds Max (2027.3) and, narrowly, Houdini 22 (APEX Script preview). Godot has no official server; it is served by several community add-ons. Engine servers are used mostly for scene/editor inspection, script editing and reading console errors, not for making art.

### Cited Findings

**Unity**

- Unity's official MCP server ships in the AI Assistant package and requires "Unity 6 (6000.0) or later with the AI Assistant package installed". It lets "any MCP-compatible AI agent ... connect to the Unity Editor". Tool categories: scene management, script editing, console access, GameObject inspection, build settings, and custom C# tools you register. [primary, 11 May 2026] — [Unity blog](https://unity.com/blog/unity-ai-mcp-how-to-get-started)
- Requirements and status: "An active trial or subscription to Unity's AI tools beta", a project connected to Unity Cloud; open beta that "may change, be limited, or be discontinued without notice". Clients named: Claude Code, Cursor, Windsurf, Claude Desktop, VS Code GitHub Copilot; integrations list also shows Kiro, Codex and Gemini. [primary, 11 May 2026] — [Unity blog](https://unity.com/blog/unity-ai-mcp-how-to-get-started)
- Unity's recommended loop: the agent reads the console, identifies the script, edits it, and rereads the console to confirm; the human opens Unity only to review. [primary, 11 May 2026] — [Unity blog](https://unity.com/blog/unity-ai-mcp-how-to-get-started)
- Community Unity servers predate it (for example `nantas/mcp-unity`). [snippet] — [GitHub](https://github.com/nantas/mcp-unity)

**Unreal Engine**

- Epic's documentation: "Unreal MCP is **Experimental**. Many features are still under development and APIs and data formats may change at any time." It is an MCP server running inside the Unreal Editor process. Transport is Streamable HTTP and SSE only at `http://127.0.0.1:8000/mcp`; "`stdio` and WebSocket transports aren't supported". [primary, page currently titled for UE 5.9, fetched 2026-11-29] — [Epic docs](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-mcp-in-unreal-editor)
- Toolsets cover actors, Blueprints and Widget Blueprints, materials, MetaSounds, PCG, Niagara, Sequencer, Slate widget inspection, profiling and automation tests. Tool search is on by default through four meta-tools: `list_toolsets`, `describe_toolsets`, `describe_tools`, `call_tool`. [primary] — [Epic docs](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-mcp-in-unreal-editor)
- Clients: Claude Code, Codex, Cursor, Gemini CLI, VS Code with GitHub Copilot, MCP Inspector; an in-editor Unreal Assistant panel hosts Claude Code, Codex, Cursor, OpenCode and custom Agent Client Protocol agents. No authentication layer; Epic says not to "expose the server beyond the local machine". Tool calls run one at a time on the game thread. [primary] — [Epic docs](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-mcp-in-unreal-editor)
- The plugin first shipped in UE 5.8, reported as released 17 June 2026. [snippet; the forum release post was not fetched] — [Epic forums: Unreal Engine 5.8 Released](https://forums.unrealengine.com/t/unreal-engine-5-8-released/2729274), [Crypto Briefing](https://cryptobriefing.com/unreal-engine-5-8-mcp-server-support/). Epic also announced Unreal MCP for UEFN. [snippet] — [Epic forums](https://forums.unrealengine.com/t/unreal-mcp-is-now-available-in-uefn/2745278)
- Third-party Unreal servers: StraySpark claims 400+ tools in the article body and 523 in its product card (internally inconsistent), with a "catalog mode" that cuts session-start cost from about 60K to about 3K tokens. [vendor, 16 Aug 2026] — [StraySpark engine comparison](https://www.strayspark.studio/blog/unity-mcp-server-vs-unreal-godot-blender-2026). `ChiR24/Unreal_mcp` (353 stars, 36 tools via a C++ Automation Bridge). [snippet, older roundup that predates the official servers] — [DEV roundup](https://dev.to/grove_chatforest/game-engine-3d-development-mcp-servers-unity-unreal-godot-roblox-phaser-and-more-4kk3)

**Godot**

- No official Godot MCP server was found. `Coding-Solo/godot-mcp` works externally: it launches the editor, runs projects through the CLI and captures debug output (MIT). [snippet] — [mcpservers.org listing](https://mcpservers.org/servers/Coding-Solo/godot-mcp)
- `tomyud1/godot-mcp` runs a WebSocket server inside the editor via a plugin ("works _from inside the editor_"), reads console output, scenes, scripts and node properties, validates and edits scripts; 3D tools arrived in 0.4.3 and driving and observing the running game in 0.5.0. Thread started 23 Feb 2026, latest post 27 May 2026. [primary forum post by the author] — [Godot forum](https://forum.godotengine.org/t/godot-free-open-source-mcp-server-addon/133890)
- User reports in that thread: Claude Desktop reporting "mock data" and spawning multiple MCP servers; the connection repeatedly dropping; `update_project_settings` deleting input event arrays (author says fixed in 0.4.1); another user reports it works well with the Pi CLI and a local model. [practitioner replies, Feb–May 2026] — [Godot forum](https://forum.godotengine.org/t/godot-free-open-source-mcp-server-addon/133890)
- Other community options: Godot MCP Enhanced (self-reported 46 tools), Godot Editor MCP, Godot MCP Toolkit in the asset library, GDAI MCP. [snippet] — [godot-mcp-enhanced README](https://cdn.jsdelivr.net/npm/godot-mcp-enhanced@0.36.0/README.en.md), [Godot Asset Library](https://godotengine.org/asset-library/asset/5375). StraySpark sells a 137-tool Godot server at $39.99. [vendor] — [StraySpark engine comparison](https://www.strayspark.studio/blog/unity-mcp-server-vs-unreal-godot-blender-2026)

**Houdini**

- SideFX showed MCP support in Houdini 22 (keynote 22 June 2026, London) as the "Apex Script Comfort Package": an MCP server connecting an LLM to a token-efficient library of APEX Script syntax, style guidelines, functions and snippets, with a validator that checks generated code before it runs. One demo produced a rig component of more than 300 lines; SideFX says the generated script has no ongoing LLM dependency. Status: "sneak peek" headed to SideFX Labs; the analyst calls it "a promising, well-scoped experiment worth trying in Labs, not yet a pipeline dependency". Scope is limited to APEX Script and character rigging. [trade press, 30 Jul 2026] — [Jon Peddie Research](https://www.jonpeddie.com/news/sidefx-and-nvidia-bring-mcp-powered-ai-agents-to-houdini-22s-rigging-workflow-at-siggraph-2026/)
- Community Houdini servers exist (for example `fxhoudinimcp`, and a Codex-to-Houdini setup through MCP and `hrpyc` tested on Houdini 21.0). [snippet] — [gfxspeak](https://gfxspeak.com/featured/the-buzz-on-mcp-inside-the-sidefx-houdini-hive/)

**Maya, 3ds Max and other Autodesk tools**

- Maya 2027.3 adds agentic capabilities to the built-in Autodesk Assistant (it can now modify a scene, not only inspect it) and a new MCP server for external tools such as Claude or ChatGPT; 3ds Max 2027.3 gets the same two routes. Prompt history is stored online for 45 days. [snippet of CG Channel; the article returned 403] — [CG Channel: Maya 2027.3](https://www.cgchannel.com/?p=180356), [CG Channel: 3ds Max 2027.3](https://www.cgchannel.com/?p=180392)
- Autodesk lists MCP servers for Revit, Fusion and Help content. [snippet] — [Autodesk MCP Servers](https://www.autodesk.com/solutions/autodesk-ai/autodesk-mcp-servers). Autodesk Fusion and SketchUp are also Claude connectors. [primary, 28 Apr 2026] — [Anthropic](https://www.anthropic.com/news/claude-for-creative-work)
- Community Maya servers: `PatrickPalmer/MayaMCP` (tested with Maya 2023 and 2025), `chadrik`'s maya-mcp-server, `dcc-mcp-maya` on PyPI. [snippet] — [mcpservers.org](https://mcpservers.org/servers/PatrickPalmer/MayaMCP), [PyPI dcc-mcp-maya](https://pypi.org/project/dcc-mcp-maya/0.9.16/)

**Cross-tool chains**

- Showcase posts describe chaining Blender MCP with engine MCP: a horror game scene with "Gemini 4 Argon, Blender MCP, Unreal MCP" (19 Oct 2026), and a fishing game with "Opus 5.5 with Unity and Blender MCP" where all models and animations were made with Blender MCP (26 Sep and 3 Oct 2026). Model names are as the posts state them. [vendor-curated showcase of individual creators' own claims, unverified] — [MCP for Blender creations](https://www.mcp-for-blender.com/creations)

### Inferences

- 2026 is the year engine and DCC vendors shipped their own MCP servers; before that every integration was community-built. Roundups written before May 2026 that say "no official Unity or Unreal MCP servers" are out of date.
- Vendor servers all picked tool discovery (meta-tools, catalog modes, default small profiles) to keep schema tokens down, which suggests large flat tool lists were a recognised problem.
- None of this is directly needed for a Three.js browser game. The engine-side equivalent for that stack is a browser automation tool (Playwright or similar) screenshotting a three.js viewer, as the gridline write-up plans.

### Gaps

- I did not find first-person reports of the Unity or Unreal official servers used for asset or animation work, only for editor and scripting tasks.
- The Maya 2027.3 and 3ds Max 2027.3 details come from a search summary; release date and tool list were not confirmed.
- No information was found on official MCP support in Cinema 4D, Substance or ZBrush.

## 3. What concrete workflows do experienced users report for getting good results?

### Takeaway

The workflows that report good results share one shape: the agent writes parametric Python (not manual vertex edits), renders fixed multi-angle previews after every step, checks numeric gates (triangle budget, transforms, UVs, silhouette overlap against the reference), and exports GLB that is validated outside Blender. Generative 3D services are used for organic shapes but arrive millions of triangles heavy and need remeshing, so several low-poly practitioners model from primitives instead.

### Cited Findings

**Visual feedback after every step**

- A practitioner building rigged fish for Godot states the core rule as "One Action, One Verification": one operation, then a screenshot checked by a vision model, then proceed or undo. Before screenshots the agent sets the camera angle and forces a redraw. A failure pattern he lists: "Vision says FAIL, code says PASS" was caused by the wrong viewport angle; fix was to set the camera to RIGHT/FRONT before the screenshot. [practitioner, posted "May 27", year not shown] — [Kossarev on DEV](https://dev.to/aleksandr_kossarev_e23623/ai-orchestrated-3d-asset-pipeline-from-jpeg-to-game-ready-glb-without-touching-blender-1akf)
- MCP for Blender's `look` tool provides multi-angle, camera, wireframe, X-ray and animation-strip views plus renders, which makes this loop a first-class tool. [primary] — [README](https://raw.githubusercontent.com/ahujasid/blender-mcp/HEAD/README.md)
- `yi00it/blender-asset-mcp` builds the rule into its instructions, which "tell it never to call an asset finished until it has viewed a render"; it defaults previews to the Standard view transform because AgX "desaturates colours heavily". [primary] — [repo](https://github.com/yi00it/blender-asset-mcp)
- The low-poly skill renders a five-view sheet each iteration and says "three iterations is normal". [primary] — [blender-LPM-skill](https://github.com/ozanzeng/blender-LPM-skill)

**Reference images and orthographic sheets, with a numeric comparison**

- `compare_silhouette.py` in the low-poly skill overlays a render on reference art and reports IoU, aspect and centroid errors; one asset went "from IoU 0.78 / 23 % aspect error to IoU 0.95 / 0.9 %". [primary; author's own figures] — [blender-LPM-skill](https://github.com/ozanzeng/blender-LPM-skill)
- The same skill's "Route C" sends a four-view sheet to Hunyuan3D v3 via fal.ai (or the local open-weights `tencent/Hunyuan3D-2mv`, about 6 GB VRAM) for organic shapes; a lion altar reached orthographic IoU 0.92 / 0.95 / 0.96. [primary; author's own figures] — [blender-LPM-skill](https://github.com/ozanzeng/blender-LPM-skill)
- For objects the camera orbits, Meshy's guide built front, side and back views first and used Multi-Image to 3D, because single images "invent the back". [aggregator restating Meshy's guide, 28 Oct 2026] — [ArtRealm AI](https://artrealmai.com/article/meshy-mcp-for-blender-game-assets-real-scale)
- A showcase post describes a studio rebuilt "from 5 photos and 3 panoramas in about 11 minutes" and a Gundam model from multi-view photos in under 10 minutes. [creators' own claims, Sep–Oct 2026, unverified] — [MCP for Blender creations](https://www.mcp-for-blender.com/creations)

**Staged, budgeted, parametric building**

- The low-poly skill's stages: (1) brief to budget (real size in metres, triangle budget, palette, engine); (2) part list of "4–12 primitive parts, each with a palette colour"; (3) a roughly 30-line recipe script using helpers such as `box`, `prism`, `lathe`, `sweep`, `bend`, `taper`, `mirror_x`; (4) look at five rendered views and fix; (5) gates; (6) deliver. Rules: "Flat shading only · silhouette before surface · one palette material, no bakes, no normal maps", "real metres, base on z = 0", "symmetry by mirror", "no coplanar faces between parts (they render black)". [primary] — [blender-LPM-skill](https://github.com/ozanzeng/blender-LPM-skill)
- Results reported by that skill: a chest at 868 tris against a 2,500 budget, a villa at 1,580 tris against 3,000, a gladius at 268 tris, a helmet at 234 tris. [primary; author's own figures] — [blender-LPM-skill](https://github.com/ozanzeng/blender-LPM-skill)
- The gridline pipeline: Claude writes `assets-src/<name>.py`, which builds the mesh from primitives and bmesh, adds an armature and actions, sets materials, renders previews and exports a GLB; runs it headless; inspects PNGs; each round trip takes about 2 seconds. "The script is the source of truth." [practitioner, 3 Nov 2026] — [gridline issue #19](https://github.com/artsaraiva/gridline/issues/19)
- Skills advise preferring `bpy.data` and `bmesh` over `bpy.ops`. [snippet] — [skills-hub: Blender Core](https://skills-hub.ai/skills/el4cteo-blender-skills-blender-core)

**Validation outside Blender**

- After export: `gltf-transform inspect` to check triangle, material and animation counts against budget, `validate` for spec errors, then `optimize`/`meshopt` for the shipped copy; for lighting, scale or effects, screenshot the GLB in a three.js viewer using Playwright. [practitioner plan, 3 Nov 2026; the smoke test was run, the full pipeline was a plan] — [gridline issue #19](https://github.com/artsaraiva/gridline/issues/19)
- Asset-check tools cover "tri budget, unapplied scale, UVs, materials, non-manifold and loose geometry, zero-area faces, origin". [primary] — [blender-bridge](https://github.com/Rambo19911/blender-bridge)

**Asset libraries and generative services called from the agent**

- MCP for Blender exposes Poly Haven, Sketchfab and Poly Pizza through `search_assets`/`import_asset`, and Meshy, Tripo, Hyper3D Rodin and Hunyuan3D through `generate_3d`. [primary] — [README](https://raw.githubusercontent.com/ahujasid/blender-mcp/HEAD/README.md)
- Meshy's six-asset hangar test (pilot, mech, hoverbike, turret, drone, crate): 267 credits (about $5.34 on Pro), about 25 minutes of agent time. Raw Meshy 7.1 models were 1.2 to 3.4 million triangles each, 11.3 million total; after Meshy Remesh about 245,000 total (pilot 1,203,680 → 41,169). Blender's Decimate at a 40,000-triangle budget left the pilot "came out crumpled" because it kept the detail map made for the dense mesh. [aggregator restating a Meshy guide, 28 Oct 2026; vendor-adjacent] — [ArtRealm AI](https://artrealmai.com/article/meshy-mcp-for-blender-game-assets-real-scale)
- Scale: tasks request `auto_size` with origin at the bottom, and the plugin "tells the agent not to rescale it"; image-based sizes are estimates (a mech came back 6.0 m when the scene needed 5 m). Codex needs `tool_timeout_sec = 600` for long generations. [aggregator, 28 Oct 2026] — [ArtRealm AI](https://artrealmai.com/article/meshy-mcp-for-blender-game-assets-real-scale)
- A low-poly developer rejected AI generators: outputs "are dense, textured meshes needing retopology to reach a low-poly look, which the source says is more work than modelling from scratch", plus licence concerns (Meshy free-plan outputs reportedly CC BY 4.0; Hunyuan3D 2.1 licence reportedly excludes the EU, UK and South Korea). [practitioner, 3 Nov 2026; licence readings are his, partly from search snippets] — [gridline issue #19](https://github.com/artsaraiva/gridline/issues/19)
- A Ubisoft paper, "From Brief to Scene: Agentic AI for Asset Production at Ubisoft", describes an agent connected to Blender via MCP assembling scenes from retrieved assets. [snippet; the ACM page was not fetched] — [ACM DOI](https://doi.org/10.1145/3819990.3820033)

**What general guides recommend**

- Use it for scene setup, lighting rigs, camera placement, basic materials, duplication and arrangement, and utility scripts; these "worked consistently". Build scenes incrementally and verify. [aggregator/vendor blog, 6 May 2026] — [MindStudio](https://www.mindstudio.ai/blog/claude-blender-mcp-real-world-performance)
- Official-connector use cases: inspect the scene before bulk changes, debug black renders, batch-apply modifiers, audit and consolidate materials, convert repeated workflows into permanent scripts. [aggregator, 29 Apr 2026] — [mcp.directory guide](https://mcp.directory/blog/claude-blender-connector-guide)

### Inferences

- The strongest technique for matching concept art is to make likeness measurable: render the model orthographically from the same view as the concept and compute silhouette IoU, aspect and centroid error, then iterate on the script until the numbers pass. This addresses the "looks roughly right" failure that screenshot-only loops leave open. It checks silhouette only; internal shapes, colour and material likeness still need a visual review by the model or the user.
- For stylised low-poly props and characters built from few parts, primitives plus helper functions (lathe, sweep, taper, mirror) are the reported sweet spot; generative services pay off for organic shapes, at the cost of remeshing.
- A project that already builds models in Three.js code can borrow the same loop without Blender: fixed-angle screenshots, numeric budgets, silhouette comparison against concept art. The published evidence here is all Blender-side; this transfer is my reasoning, not a reported result.

### Gaps

- I found no first-person write-up that reports using geometry nodes successfully through an agent. The only data point is negative (see section 5).
- No controlled comparison was found between "MCP live session" and "headless script" quality; the preference for headless is argued from safety and reproducibility.
- The gridline pipeline's full run (rigged soldiers in a three.js viewer) had not happened at the time of the issue; only the smoke test was done.

## 4. How well do agents handle rigging, skinning, weight painting and keyframe animation through these tools?

### Takeaway

Scripted armature creation, rigid bone-parenting, procedural keyframes and GLB export with actions work. Automatic skin weights are the weak point: Blender's heat weighting fails on thin, non-manifold or AI-generated meshes, so practitioners replace it with computed weights or proxy transfer and verify by posing each bone. General guides still say production character rigging through MCP is "not realistic"; the one detailed success story needed about two hours for the first model.

### Cited Findings

- General assessment: basic object animation works and keyframing is possible, but "Creating a properly rigged character with weight painting, bone constraints, and inverse kinematics is not realistic" with current MCP capabilities; "animation curves and timing" are listed among things that failed or needed heavy correction; sculpt mode is not accessible. [aggregator/vendor blog, 6 May 2026] — [MindStudio](https://www.mindstudio.ai/blog/claude-blender-mcp-real-world-performance)
- Counter-example with details: six animated fish rigged and exported to Godot 4 by an agent writing bpy through BlenderMCP, checked by a Qwen vision model. Per-model steps: decimate (ratio 0.15–0.3), create the armature (spine chain, fins, jaw), parent with empty vertex groups, assign weights, vision-check by rotating each bone and confirming only the target deforms, zero weight leaks, create a 60-frame swim loop (sine wave on the spine chain), vision-check that frame 1 matches frame 60, bake the action with visual keying and clear constraints, export GLB with animations and shape keys. [practitioner, "May 27", year not shown] — [Kossarev on DEV](https://dev.to/aleksandr_kossarev_e23623/ai-orchestrated-3d-asset-pipeline-from-jpeg-to-game-ready-glb-without-touching-blender-1akf)
- Numbers from that write-up: about 2 hours for the first rigged GLB and about 10 minutes for later ones; 15–20 vision checks per model at first and 3–5 later; 3–4 export attempts at first, usually first try later; 2–5 iterations per bone. [practitioner] — [Kossarev on DEV](https://dev.to/aleksandr_kossarev_e23623/ai-orchestrated-3d-asset-pipeline-from-jpeg-to-game-ready-glb-without-touching-blender-1akf)
- Rigging failures and fixes from that write-up: `ARMATURE_AUTO` fails on thin geometry such as fins (fix: Gaussian weight assignment per bone, sigma 0.03, threshold 0.05, then normalise and smooth); utility bones with `use_deform=True` at the origin take all the weights (fix: `use_deform = False` and re-bind); `rotation_euler` has no effect after GLB import because rotation mode is quaternion (fix: set `rotation_mode='XYZ'`); the whole body moves when rotating a fin because of `use_connect=True`; the jaw nods the head in the engine because rest pose is not identity (fix: align bones to world axes, roll = 0); bone scale was ignored by Godot 4 (fix: shape keys); orphan animations in the exported GLB from the previous model (fix: full purge between models); multi-bone instructions broke the agent (fix: one bone per call). [practitioner] — [Kossarev on DEV](https://dev.to/aleksandr_kossarev_e23623/ai-orchestrated-3d-asset-pipeline-from-jpeg-to-game-ready-glb-without-touching-blender-1akf)
- A community rigging skill (Blender 5.2) encodes the same lesson: `bind_mesh.py` uses heat weights, then falls back to proxy transfer for non-manifold, kitbashed or AI meshes, then cleans to 4 influences and normalises. The heat failure message is "Bone Heat Weighting: failed to find solution". It adds a stress test (`stress_poses.py`, then reviewing frames 1, 10, 20, 30, 40 and 50 with `look(mode="frames")`) and a rule that the Rigify fit only scales the rig, so joints must be placed by hand in X-ray. [skill listing, condensed; fetched 2026-11-29] — [el4cteo Blender Character Rigging skill](https://www.typingmind.com/skills/el4cteo-blender-character-rigging)
- Rules in that skill relevant to mobile and web: at most 4 influences per vertex for mobile, weights always normalised and below 0.01 removed; only DEF bones exported; `.L`/`.R` suffixes; armature object scale 1 and rotation 0 applied before skinning; "Props get 100% weight to one bone"; parenting with "Keep Transform" over unapplied scale causes a double transform; in Blender 5.0 `bone.select` was removed. [skill listing] — [el4cteo Blender Character Rigging skill](https://www.typingmind.com/skills/el4cteo-blender-character-rigging)
- Avoiding skinning altogether: for blocky soldiers the gridline plan is "Rigid parts parented to bones avoid weight painting", with about eight hand-keyed clips (idle, walk, run, crouch, aim/fire, reload, hit, die) written in script as the fallback. [practitioner plan, 3 Nov 2026] — [gridline issue #19](https://github.com/artsaraiva/gridline/issues/19)
- glTF export pitfalls for rigs: glTF only supports rotations as quaternions; the Blender exporter defaults to cubic spline interpolation; rotation and scale present at parenting time are not exported and "causes major breaks in the rigging when loaded from glTF"; modifiers must be applied before export. [course guide; undated, older; snippet only] — [Cal Poly Blender export guide](https://users.csc.calpoly.edu/~zwood/teaching/csc572/docs/blender-export-guide.html)
- Houdini: SideFX's APEX Script MCP preview is specifically a rigging assistant, generating procedural rig code (a 300+ line component in one demo) grounded in a syntax library and validated before running. [trade press, 30 Jul 2026] — [Jon Peddie Research](https://www.jonpeddie.com/news/sidefx-and-nvidia-bring-mcp-powered-ai-agents-to-houdini-22s-rigging-workflow-at-siggraph-2026/)
- Animation sources considered by a solo dev: Mixamo avoided for a public repo on licence grounds (his reading of a community FAQ; the Adobe FAQ was unreadable); Quaternius Universal Animation Library Standard lists 45 clips as CC0. [practitioner, 3 Nov 2026] — [gridline issue #19](https://github.com/artsaraiva/gridline/issues/19), [Quaternius itch page](https://quaternius.itch.io/universal-animation-library)
- Showcase claim: a Unity fishing game where "all models and animations" were made with Blender MCP (26 Sep and 3 Oct 2026). [creator's own claim, unverified] — [MCP for Blender creations](https://www.mcp-for-blender.com/creations)

### Inferences

- What works is everything that can be stated as numbers: bone positions, parenting, per-bone rotations per frame, loop closure (first frame equals last), bake and export. What fails is everything that depends on a solver or on judgement: automatic weights on awkward meshes, timing and "feel" of curves.
- Characters made of rigid segments, each parented to one bone (or weighted 100% to one bone), sidestep the main failure. This fits stick-figure and segmented stylised characters well. Smooth joints then need a design answer (overlapping caps, spheres at joints) instead of weight blending.
- Posing each bone and looking at the result is the rigging analogue of the screenshot loop; the reported success depended on it.
- A pipeline that already has per-frame skeleton poses as data can drive a model directly from that data, which avoids agent-authored animation curves, the area the sources rate worst.

### Gaps

- No first-person report was found of an agent rigging and skinning a smooth-skinned humanoid low-poly character and verifying it in Three.js.
- No source measured agent success rates on weight painting; the evidence is two detailed skills/write-ups and general guides.
- Whether Meshy's or Tripo's auto-rigging endpoints are callable through MCP for Blender was not confirmed; the Meshy article does not mention rigging.

## 5. What do practitioners say are the failure modes, and how do they mitigate them?

### Takeaway

The recurring failures are imprecise spatial placement and proportions, non-executable or outdated bpy code, quality decay as scenes grow or the agent runs unattended, token cost from screenshots and large tool schemas, and connection/timeouts on long operations. Mitigations are small steps with render checks, numeric gates, bundled API documentation, restricted tool sets, checkpoints, and stop-rules for repeated failure.

### Cited Findings

**Spatial reasoning and proportions**

- "Claude's spatial understanding is imprecise"; objects land approximately where described and "exact positioning often requires several rounds of correction". Judgement-based work such as proportions and whether something "looks right" failed or needed heavy correction; organic shapes failed. [aggregator/vendor blog, 6 May 2026] — [MindStudio](https://www.mindstudio.ai/blog/claude-blender-mcp-real-world-performance)
- "LLMs are good at language, not spatial reasoning." Precise positioning, proportions and complex geometry are unreliable; scenes degrade as they grow. [aggregator, updated 24 Aug 2026] — [ChatForest review](https://chatforest.com/reviews/blender-mcp-server/)
- Academic baseline (older, April 2025): BlenderGym has 245 start–goal scene pairs across object placement, lighting, procedural material, blend shape and procedural geometry editing; "even the state-of-the-art VLM system struggles with tasks relatively easy for human Blender users". Procedural material and geometry editing were the hardest to generate executable code for. The models tested (for example Claude 3.5 Sonnet) are two generations old, so the absolute numbers no longer hold; the task ranking may. [primary paper, CVPR 2025] — [BlenderGym](https://arxiv.org/abs/2504.01786v1)
- BlenderGym also found that inference compute "is not uniformly effective and can be optimized by strategically distributing it between generation and verification". [primary paper, April 2025] — [BlenderGym](https://arxiv.org/abs/2504.01786v1)
- Geometry Nodes networks are listed among things that failed or needed heavy correction; complex modifier stacks and procedural texture nodes were hit or miss. [aggregator/vendor blog, 6 May 2026] — [MindStudio](https://www.mindstudio.ai/blog/claude-blender-mcp-real-world-performance)
- A head requested from the model came out "head-shaped but structurally unusable". [snippet; original source not identified] — [Hackaday, 18 May 2025 (older)](https://hackaday.com/2025/05/18/mcp-blender-addon-lets-ai-take-the-wheel-and-wield-the-tools)

**Code errors and API drift**

- "Claude still makes Python errors"; "complex scripts often require multiple iterations before they run correctly". [aggregator/vendor blog, 6 May 2026] — [MindStudio](https://www.mindstudio.ai/blog/claude-blender-mcp-real-world-performance)
- Mitigation by documentation lookup: the official server bundles two search tools over the Blender Python API reference and manual; MCP for Blender added `describe_node_type` and `bpy_api_lookup` on 15 Sep 2026; StraySpark ships an offline index of RNA types and operators. [vendor, 25 Sep 2026] — [StraySpark comparison](https://www.strayspark.studio/blog/official-blender-mcp-server-comparison-2026). SideFX took the same approach for APEX Script, adding a validator. [trade press, 30 Jul 2026] — [Jon Peddie Research](https://www.jonpeddie.com/news/sidefx-and-nvidia-bring-mcp-powered-ai-agents-to-houdini-22s-rigging-workflow-at-siggraph-2026/)
- Version-specific breakage exists across Blender 4.x/5.x (for example `bone.select` removed in 5.0). [skill listing] — [el4cteo rigging skill](https://www.typingmind.com/skills/el4cteo-blender-character-rigging). One solo dev notes that context7 has Blender API docs for 4.2 and 4.5 and the manual up to 5.0 while his installed Blender is 5.2.1. [practitioner, 3 Nov 2026] — [gridline issue #19](https://github.com/artsaraiva/gridline/issues/19)
- With headless runs, `--python-exit-code 1` makes script errors fail the shell call so the agent sees them. [practitioner, 3 Nov 2026] — [gridline issue #19](https://github.com/artsaraiva/gridline/issues/19)

**Unattended runs and loops**

- "If you let it just run unattended for an hour, you'll get geometry soup." [snippet of a Medium post that returned 403; date not confirmed] — [Medium: Claude drives Blender through MCP](https://medium.com/@creativeaininja/claude-drives-blender-through-mcp-now-heres-what-actually-changes-684f28f78c7b)
- An agent got stuck on repeated failures; fixed with a rule to switch strategy after three failed attempts. [practitioner] — [Kossarev on DEV](https://dev.to/aleksandr_kossarev_e23623/ai-orchestrated-3d-asset-pipeline-from-jpeg-to-game-ready-glb-without-touching-blender-1akf)
- "The bottleneck shifted from "learning Blender" to "debugging AI prompts.""; "Quality is described as limited by human judgment." [practitioner] — [Kossarev on DEV](https://dev.to/aleksandr_kossarev_e23623/ai-orchestrated-3d-asset-pipeline-from-jpeg-to-game-ready-glb-without-touching-blender-1akf)
- Checkpoints before named operations so failed attempts can be rolled back. [primary] — [blender-asset-mcp](https://github.com/yi00it/blender-asset-mcp)
- A showcase author says a six-hour transformer build was frustrating. [creator's own claim, 4 Oct 2026] — [MCP for Blender creations](https://www.mcp-for-blender.com/creations)

**Context and token cost**

- Tool-schema size: a full 556-tool catalogue costs 273,288 schema tokens versus about 9,456 for a 22-tool default profile; the vendor asserts tool counts above roughly 40 degrade model performance (its assessment, not a measurement). [vendor, 16 Aug 2026] — [StraySpark engine comparison](https://www.strayspark.studio/blog/unity-mcp-server-vs-unreal-godot-blender-2026)
- Epic's server enables tool search by default through four meta-tools instead of listing every tool. [primary] — [Epic docs](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-mcp-in-unreal-editor)
- Screenshots are image uploads with token cost; advice is to disable auto-screenshots for routine batch jobs and chunk prompts for large scenes. [aggregator, 29 Apr 2026] — [mcp.directory guide](https://mcp.directory/blog/claude-blender-connector-guide). StraySpark claims its v3 vision captures are about 20× smaller than v2's. [vendor] — [StraySpark engine comparison](https://www.strayspark.studio/blog/unity-mcp-server-vs-unreal-godot-blender-2026)

**Connection, timeouts and security**

- No automatic reconnection after a Blender crash; the first command sometimes fails; complex operations time out. [aggregator, updated 24 Aug 2026] — [ChatForest review](https://chatforest.com/reviews/blender-mcp-server/). README advice: "Try simplifying your requests or breaking them into smaller steps." [primary] — [README](https://raw.githubusercontent.com/ahujasid/blender-mcp/HEAD/README.md)
- Heavy renders block Blender's main thread and cause client timeouts. [primary] — [blender-asset-mcp](https://github.com/yi00it/blender-asset-mcp)
- Every major server runs unsandboxed Python: the official server "without any guards" (VM recommended) [vendor restating Blender Lab docs] — [StraySpark comparison](https://www.strayspark.studio/blog/official-blender-mcp-server-comparison-2026); blender-bridge "runs arbitrary Python with your user's rights" [primary] — [blender-bridge](https://github.com/Rambo19911/blender-bridge). Prompt-injection in tool docstrings was a real issue in MCP for Blender, fixed via PR #237 on 4 June 2026. [aggregator] — [ChatForest review](https://chatforest.com/reviews/blender-mcp-server/)
- Imported-asset provenance: one-click imports mix licences. [practitioner, 3 Nov 2026] — [gridline issue #19](https://github.com/artsaraiva/gridline/issues/19)

**Export and engine mismatches**

- Applied transforms, axis conventions, frame rate and unsupported bone scale each caused failures that only showed up after import into the engine. [practitioner] — [Kossarev on DEV](https://dev.to/aleksandr_kossarev_e23623/ai-orchestrated-3d-asset-pipeline-from-jpeg-to-game-ready-glb-without-touching-blender-1akf)

### Inferences

- The failure list has been stable from 2025 to late 2026 even as models improved: proportions and "does it look like the reference" remain the least reliable parts, and mitigation moved from better prompting to measurement (silhouette IoU, budgets, pose stress tests).
- Because verification is where compute pays off, an agent workflow should spend effort on a dependable, fixed set of views and numeric checks, not on longer generation prompts.
- Checks must run in the target runtime. Several reported bugs were invisible in Blender and appeared only in the engine, so a Three.js screenshot step belongs in the loop.

### Gaps

- No Hacker News or Reddit threads were retrieved; the search returned none, so community sentiment from those forums is missing from these notes.
- No measured data on token cost per asset for screenshot-heavy loops with current models.
- The "geometry soup" quote comes from a search snippet of a paywalled post; its date and full context are unverified.

## 6. Are there published examples of high-quality finished results made mostly by agents through these tools, and what quality level was reached?

### Takeaway

Published examples exist in volume by autumn 2026 (environment scenes, hard-surface models, small Three.js and Unity games, short animated sequences), but almost all are social posts curated by tool vendors, and none found is an independently reviewed shipped game or film. The verifiable quality level is "working rigged GLBs in an engine" and "low-poly props within budget"; one creator describes his result as a "PS3-era" target.

### Cited Findings

- MCP for Blender's own showcase page embeds creator posts (all claims are the creators' own, the page is curated by the project, and model names are as posted): a Three.js game "one-shot" with "Opus 5.5, Blender MCP, Magnific MCP", 24-hour runtime, no external assets, where the author says it has too many effects (13 Oct 2026); a swamp scene ported to Three.js WebGPU (30 Oct 2026); a browser game via WASM and WebGPU (12 Sep 2026); a cyberpunk apartment praised for wet floors and rust detail (27 Oct 2026); a wilderness hotel with 13,698 meshes, about 10.7M triangles and a 489 MB scene (12 Oct 2026); a fighter jet for under $1 in about 25 minutes at a "PS3-era" target (25 Jul 2026); a Suno-timed animated video taking 3 hours 27 minutes (9 Oct 2026). — [MCP for Blender creations](https://www.mcp-for-blender.com/creations)
- In the same showcase, character work is often not agent-modelled: a motorcycle animation scene used Tripo for the character and Blender MCP for the bike and city (19 Oct 2026). — [MCP for Blender creations](https://www.mcp-for-blender.com/creations)
- 3D-Agent's site describes a 25-second 1080p film and a horror short built in Blender with its agent. [vendor marketing, snippet, unverified] — [3D-Agent](https://3d-agent.com/). The same vendor reports a spiral staircase built in about 8 minutes and exported to FBX for Unity, and stresses that "clean geometry is what decides whether you can actually keep working on the output". [vendor-promotional] — [DEV post](https://dev.to/glglgl/from-blender-mcp-to-3d-agent-the-evolution-of-ai-powered-blender-modeling-1m7d)
- Six rigged, animated fish running in a Godot 4 aquarium; no formal quality metrics; most later exports succeeded first try. [practitioner] — [Kossarev on DEV](https://dev.to/aleksandr_kossarev_e23623/ai-orchestrated-3d-asset-pipeline-from-jpeg-to-game-ready-glb-without-touching-blender-1akf)
- Low-poly Roman prop set (chest, villa, gladius, scutum, helmet, column) with tri counts between 224 and 1,580 and passing gate reports. [skill author's own examples] — [blender-LPM-skill](https://github.com/ozanzeng/blender-LPM-skill)
- Meshy's six-asset hangar scene, about 245,000 triangles after remesh, built in about 25 minutes of agent time. [vendor-adjacent, 28 Oct 2026] — [ArtRealm AI](https://artrealmai.com/article/meshy-mcp-for-blender-game-assets-real-scale)
- Sober assessments: "Use it for rapid prototyping, not production output"; avoid it for "organic or character work". [aggregator/vendor blog, 6 May 2026] — [MindStudio](https://www.mindstudio.ai/blog/claude-blender-mcp-real-world-performance). The official server itself is pitched at analysis, debugging and scripting, not at generating art. [vendor restating Blender Lab positioning] — [StraySpark comparison](https://www.strayspark.studio/blog/official-blender-mcp-server-comparison-2026)
- A widely shared "$100M sci-fi horror" corridor scene demo exists but is anecdotal. [snippet] — [bunpav blog](https://bunpav.com/blog/claude-blender-mcp-agentic-scene-generation)

### Inferences

- The showcase skews toward environments, hard-surface objects and atmosphere (lighting, materials), which matches where agents are reported strong. Characters in the showcased work usually come from a generative 3D service, not from agent modelling.
- The May 2026 "prototyping only" verdicts predate the model generation used in the October 2026 showcase posts, so capability likely moved during the year; the showcase evidence is self-selected, so the size of that move cannot be judged from it.
- No source demonstrates the specific target of polished, top-tier mobile-game character quality produced mostly by an agent. The closest verified results are clean budgeted low-poly props and simple rigged creatures.

### Gaps

- No independently reviewed shipped game or film made mostly through agent-driven DCC tools was found.
- No conference talk (Blender Conference, SIGGRAPH beyond the SideFX demo) or 80.lv/CG Cookie article on agent-driven workflows was retrieved.
- The Ubisoft paper was not read (ACM redirect not followed), so its results and quality level are unknown.

## 7. What prompt or instruction-file practices do people recommend for agent-driven Blender or engine work?

### Takeaway

The practices that recur are: package the workflow as a skill with helper scripts and machine-checkable gates, keep each agent action small and verified, write hard rules for style and units, give the agent API documentation lookup, accumulate a symptom-cause-fix table from failures, and treat the generating script as the asset's source of truth.

### Cited Findings

- Skills with bundled scripts: the low-poly skill ships `lpm.py` helpers, `render_views.py`, `inspect_scene.py`, `gate_report.py` and `compare_silhouette.py`, and per asset delivers a `.blend`, export file, palette texture, view sheets, renders, a turntable, measurements, a gate report and an asset card. It works with Claude Code, Codex or Cursor via `SKILL.md`. [primary] — [blender-LPM-skill](https://github.com/ozanzeng/blender-LPM-skill)
- Scripts return JSON and verification scripts exit with a status code the harness can check. [skill listings] — [el4cteo rigging skill](https://www.typingmind.com/skills/el4cteo-blender-character-rigging), [xlang-ai Blender skill, snippet](https://www.skillsdirectory.com/skills/xlang-ai-blender)
- Hard style rules stated as short imperatives: "Flat shading only · silhouette before surface · one palette material, no bakes, no normal maps"; "real metres, base on z = 0"; "every triangle earns its place"; explicit triangle budgets per asset. [primary] — [blender-LPM-skill](https://github.com/ozanzeng/blender-LPM-skill)
- Finish rule: instructions "tell it never to call an asset finished until it has viewed a render". [primary] — [blender-asset-mcp](https://github.com/yi00it/blender-asset-mcp)
- Granularity rules: "One Action, One Verification"; one bone per call; switch strategy after three failed attempts; full scene cleanup script between models. [practitioner] — [Kossarev on DEV](https://dev.to/aleksandr_kossarev_e23623/ai-orchestrated-3d-asset-pipeline-from-jpeg-to-game-ready-glb-without-touching-blender-1akf)
- Knowledge base from failures: that author kept 2300+ lines of notes and a symptom/cause/fix table, and says "Fix one line in the VLM prompt — the entire system gets smarter." Human role: "The human speaks problems. The AI translates them into Blender Python." [practitioner] — [Kossarev on DEV](https://dev.to/aleksandr_kossarev_e23623/ai-orchestrated-3d-asset-pipeline-from-jpeg-to-game-ready-glb-without-touching-blender-1akf)
- Pitfall lists inside skills (operator context requirements, modifier order, version changes such as the 5.0 `bone.select` removal) so the agent does not rediscover them. [skill listing] — [el4cteo rigging skill](https://www.typingmind.com/skills/el4cteo-blender-character-rigging)
- Script as source of truth, committed with the GLB; safe headless flags (`--factory-startup`, `-Y`, `--python-exit-code 1`); external validation commands written into the pipeline. [practitioner, 3 Nov 2026] — [gridline issue #19](https://github.com/artsaraiva/gridline/issues/19)
- Engine side: Unity lets you register custom C# MCP tools for project-specific workflows; Epic lets you add toolsets and server instructions; a Godot user needed a custom SKILL file for Antigravity. [primary / practitioner] — [Unity blog](https://unity.com/blog/unity-ai-mcp-how-to-get-started), [Epic docs](https://dev.epicgames.com/documentation/en-us/unreal-engine/unreal-mcp-in-unreal-editor), [Godot forum](https://forum.godotengine.org/t/godot-free-open-source-mcp-server-addon/133890)
- Operational hygiene: save or work on a copy before destructive operations; rotate API keys after shared or recorded runs; do not run two MCP servers against one Blender instance. [primary / aggregator] — [README](https://raw.githubusercontent.com/ahujasid/blender-mcp/HEAD/README.md), [ArtRealm AI](https://artrealmai.com/article/meshy-mcp-for-blender-game-assets-real-scale), [mcp.directory guide](https://mcp.directory/blog/claude-blender-connector-guide)
- Community skill directories list many Blender skills (headless bpy, rigging, web pipelines, toolkits); quality varies and most are unreviewed. [snippets] — [Snyk roundup](https://snyk.io/articles/top-claude-skills-3d-modeling-game-dev-shader-programming), [skills.sh blender-toolkit](https://skills.sh/dev-gom/claude-code-marketplace/blender-toolkit)

### Inferences

- The effective instruction files are short on prose and long on executable checks. The pattern is: a brief with numbers (size, budget, palette), a small library of shape helpers, a fixed render sheet, a gate script that prints pass/fail, and a growing pitfalls table.
- These practices are tool-agnostic. A project that builds models in Three.js code and already has a screenshot script and a preview page can adopt the same structure: a fixed view sheet, a silhouette comparison against concept art, budgets, and a "not finished until viewed" rule, without adding Blender.
- If Blender is added later, the lowest-risk entry is headless scripts committed to the repo plus `gltf-transform` validation; the official Blender Lab server is the cleaner choice if a live session is wanted, since it has no telemetry or asset-store imports.

### Gaps

- No official skill or rules file from Blender Foundation or Anthropic for Blender work was found; all are community-authored.
- No comparison data on which instruction practices measurably improve output; the recommendations are practitioner experience and tool-author design choices.
- Most skill directory entries were seen only as listings; I read two skills in detail (low-poly modelling, character rigging) and neither has independent reviews.
