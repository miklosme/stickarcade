// Source-art jobs for the remade 2D UI sprites (32 sprites, 46 frames across 10 sheets: 24 remade
// Original UI sprites plus the 2-frame sound-toggle button `s_button_sound`, 4 two-frame keyboard
// tutorial keycaps `s_key_{left,right,s,d}`, and 3 keyboard tutorial text banners).
// Run with `bun run ui:art [name ...] [--force]`, then pack with `bun run ui:build`.
//
// Each job passes the approved title logo (`concept-art/renders/07-logo/logo-graffiti-wood.webp`)
// as Image 1 for the look (painted wood, glossy red with cream-white bevelled rim, charcoal sawn
// wood with worn edges, matte ivory skull, warm upper-right sun, cool fill, no ink outlines), and
// a layout card of the Original sprites on flat chroma-key green (#00ff00) as Image 2 so every
// sprite keeps its exact words, proportions, silhouette and grid cell.
//
// Shared layout definitions (`CARD_W`, `CARD_H`, `slots`) are read by both `scripts/ui-art.ts`
// (which draws the layout cards) and `scripts/ui-build.ts` (which keys and slices each cell).

export const CARD_W = 1376;
export const CARD_H = 768;
export const KEY_RGB: [number, number, number] = [0, 255, 0];

export interface CardSlot {
  /** Exact sprite name in src/game/original.json (or a custom UI sprite name when `customSize` is set). */
  sprite: string;
  /** Frame index (default 0). */
  frame?: number;
  /** Cell rectangle on the 1376x768 layout card (and 2x on the 2K output). */
  cell: [x: number, y: number, w: number, h: number];
  /** Scale of the Original sprite inside the cell on the layout card. */
  cardScale: number;
  /**
   * Logical size [width, height] in game pixels for UI sprites that do not exist in
   * src/game/original.json (e.g. `s_button_sound`). Origin defaults to the center `[w / 2, h / 2]`.
   */
  customSize?: [w: number, h: number];
  /**
   * Optional procedural layout-card guide drawn by `scripts/ui-art.ts` instead of an Original sprite
   * (for custom UI sprites or replaced icons like the X share tile).
   */
  cardGuide?:
    | 'x-tile'
    | 'sound-on'
    | 'sound-off'
    | 'fullscreen-enter'
    | 'fullscreen-exit'
    | 'key-left-up'
    | 'key-right-up'
    | 'key-s-up'
    | 'key-d-up'
    | 'key-left-down'
    | 'key-right-down'
    | 'key-s-down'
    | 'key-d-down'
    | 'text-move-keys'
    | 'text-punch-key'
    | 'text-kick-key'
    | 'scoreboard-panel'
    | 'scoreboard-badge'
    | 'prompt-panel'
    | 'btn-leave'
    | 'btn-ok'
    | 'btn-cancel'
    | 'text-leave-title'
    | 'text-leave-body'
    | 'text-your-name'
    | 'text-slide-hold'
    | 'text-hold-thumb'
    | 'stick-base'
    | 'stick-knob';
  /**
   * Optional Original sprite drawn on the layout card for a custom UI sprite (e.g. `s_hand_hold`
   * is drawn from `s_hand_tap`, and the prompt asks the model to leave out its tap ring).
   */
  cardSprite?: string;
  /** Origin [x, y] in game pixels for a custom UI sprite (default: the centre of `customSize`). */
  customOrigin?: [x: number, y: number];
  /** Optional non-uniform Y scale multiplier on the card (used for thin strips like s_tutorial_line). */
  cardScaleY?: number;
  /**
   * Optional uniform glyph scale (< 1) on the layout card: shrinks each connected letter uniformly
   * (no stretching) while keeping the outer horizontal span pinned, increasing letter spacing so a
   * 3D bevel and dark back-rim land on the Original sprite's exact aspect ratio.
   */
  cardGlyphScale?: number;
  /**
   * Optional opaque dark guide-bar height multiplier (for semi-transparent Original plaques like
   * s_button_tutorial whose translucent bar nearly vanishes on chroma-key green).
   */
  cardBarScaleY?: number;
  /**
   * How scripts/ui-build.ts fits the sliced sprite onto the Original's 2x frame:
   * - 'painted': scale to fit inside the Original sprite's non-transparent bounding box, centered on it.
   * - 'height': scale to match the Original sprite's painted height, centered on its painted middle.
   * - 'stretch': scale X and Y independently to match the Original's painted bbox (for thin lines/bars).
   * - 'corner-tr': anchor top-right flush to the Original sprite's top-right corner (s_hud_monsters).
   * - 'hang-top': match the Original's painted width and anchor flush to y = 0 at the top edge (s_hud_score).
   * - 'digit': fit inside digitMetrics[frame] horizontally and the Original digit's vertical band.
   * - 'hand': align on the Original sprite's full painted bounding box preserving fingertip origin.
   */
  fit: 'painted' | 'height' | 'stretch' | 'corner-tr' | 'hang-top' | 'digit' | 'hand';
  /** Optional fraction (0..1) of the extracted slot height to trim from the top (e.g. long hanging posts). */
  trimTop?: number;
}

export interface UiJob {
  name: string;
  /** Extra repo-relative reference images after Image 1 (logo) and Image 2 (layout card). */
  extraRefs?: string[];
  slots: CardSlot[];
  prompt: string;
}

const STYLE = `STYLE: UI assets for a top-earning stylized action game on a phone, matching the exact look and material family of Image 1 (the game's title logo). Chunky, confident, slightly exaggerated shapes with soft round corners and wide bevels, like a well-made wooden toy and hand-crafted arcade sign. Surfaces are smooth hand-painted materials: warm painted crate wood with subtle broad wood grain, bold painted red wood with raised cream-white bevelled rims, satin charcoal-black sawn wood with lighter warm worn edges, matte ivory bone/gloved shapes. Clean, saturated, warm colour; shadows are darker, cooler shades of the same hue, never muddy grey or black. One warm sun from the upper right, a cool soft fill from the sky, and a bright warm rim of light along top-right bevels. No ink outlines, no photo textures, no scratches, no noise, no fine clutter: every piece must read crisply at a glance on a phone screen.`;

const KEY_RULE = `BACKDROP: Keep the exact grid layout, positions, and proportions of Image 2. Replace ONLY the elements of Image 2 with their remade versions in the exact same places. Every background pixel outside the UI elements MUST be one completely flat, uniform pure chroma-key green (#00ff00): no gradient, no drop shadows on the green, no ambient glow on the green, no outlines, no labels, no dividing lines, no grid boxes, nothing else in the picture. Leave generous flat pure green (#00ff00) empty space between every element so none touch.`;

export const jobs: UiJob[] = [
  {
    name: 'ui-buttons-main',
    slots: [
      { sprite: 's_button_play', cell: [20, 16, 510, 236], cardScale: 2.05, fit: 'painted' },
      { sprite: 's_button_continue', cell: [548, 16, 808, 236], cardScale: 1.95, fit: 'painted' },
      { sprite: 's_button_menu', cell: [20, 268, 510, 232], cardScale: 2.05, fit: 'painted' },
      { sprite: 's_button_highscore', cell: [548, 268, 808, 232], cardScale: 2.35, fit: 'painted' },
      { sprite: 's_button_back', cell: [20, 516, 570, 236], cardScale: 1.85, fit: 'painted' },
    ],
    prompt: `${STYLE}

Image 1 is the game's approved 3D wood-graffiti title logo, passed as the style and material reference.
Image 2 is a layout card showing five original 2009 UI buttons on a flat green backdrop.

Remake all five buttons of Image 2 in the exact painted-wood look of Image 1, STRICTLY matching each button's exact position, exact wide rectangular silhouette, exact aspect ratio (DO NOT make any button taller or narrower than its rectangle in Image 2!), and exact wording:
1. Top-left ("PLAY"): a chunky bevelled rectangular plaque sawn from thick wood and painted rich crimson red (matching the red letters of Image 1, with faint broad wood grain, raised cream-white painted inner border rim, soft slightly hand-cut rounded corners, warm lighter red top-right bevel, deep dark-red bottom-left thickness). Keep the exact 2.3:1 wide rectangle of Image 2. Centered on it in large, bold, raised cream-white wooden capitals: "PLAY".
2. Top-right ("CONTINUE"): the exact same red painted-wood bevelled plaque style as "PLAY", keeping Image 2's exact very wide, sleek 4.3:1 rectangle (same height as "PLAY", almost twice as wide — do NOT make it taller!), with bold raised cream-white wooden capitals: "CONTINUE".
3. Middle-left ("MENU"): the exact same red painted-wood bevelled plaque style as "PLAY", matching Image 2's exact 2.3:1 rectangle, with bold raised cream-white wooden capitals: "MENU".
4. Middle-right ("SCOREBOARD"): a sleek, wide bevelled rectangular plaque sawn from thick wood and painted satin charcoal-black (matching the charcoal splat board of Image 1, with subtle warm worn bevel edges and broad faint wood grain), keeping Image 2's exact wide 4.1:1 rectangle (do NOT make it taller!), with bold raised cream-white wooden capitals: "SCOREBOARD".
5. Bottom-left ("BACK TO MAIN MENU"): the exact same satin charcoal-black painted-wood bevelled plaque style as "SCOREBOARD", matching Image 2's exact 2.7:1 rectangle, with crisp bold raised cream-white wooden capitals on two lines: "BACK TO" on line 1, "MAIN MENU" on line 2.

TYPOGRAPHY: Every word must be spelled 100% accurately, cleanly centred inside its plaque, using one consistent bold hand-cut arcade capital font across all five buttons (chunky, slightly playful like Image 1, but straight and super legible at small size). No extra icons, no bolts or nails, no glow and no drop shadows onto the green backdrop.

${KEY_RULE}`,
  },
  {
    name: 'ui-icons',
    extraRefs: ['concept-art/renders/03-objects/powerup-shield.webp'],
    slots: [
      { sprite: 's_button_pause', cell: [700, 16, 310, 356], cardScale: 9.0, fit: 'height' },
      { sprite: 's_skull', cell: [1030, 16, 326, 356], cardScale: 4.5, fit: 'painted' },
      { sprite: 's_powerup_bonus_icon', cell: [20, 392, 340, 356], cardScale: 5.5, fit: 'painted' },
      { sprite: 's_powerup_shield', cell: [380, 392, 460, 356], cardScale: 4.0, fit: 'painted' },
    ],
    prompt: `${STYLE}

Image 1 is the game's approved 3D wood-graffiti title logo, passed as the style and material reference (including the exact matte ivory Skeleton skull on the i).
Image 2 is a layout card showing four original 2009 UI icons on a flat green backdrop.
Image 3 is the approved 3D render of the winged steel shield power-up, passed as reference for the bottom-middle shield icon.

Remake all four items of Image 2 in their exact positions and proportions:
1. Top-third (Pause "||" icon): two chunky vertical bevelled bars of warm cream-white painted wood side by side with a crisp dark charcoal-brown wooden back-rim around each bar (so they pop clearly against both bright sky and white glow). Keep the exact tall vertical proportions of the two pause bars in Image 2.
2. Top-right (Lives skull): the exact matte ivory cartoon Skeleton skull from Image 1, seen straight on from the front — smooth round matte ivory bone, wider at the top, two big round dark eye sockets, a small triangular nose hole, four blunt rounded teeth at the bottom, no lower jaw, warm upper-right sunlight and soft warm underside shading.
3. Bottom-left (Bonus "B" HUD icon): a single chunky hand-cut capital letter "B" sawn from painted red wood with a raised cream-white rim and a thin dark charcoal back-edge, matching the exact red-with-cream-rim lettering style of Image 1 so it stands out sharply over dark soil.
4. Bottom-middle (Shield HUD icon): the winged steel shield of Image 3, seen straight on from the front — bevelled semi-gloss cool steel heater shield flanked by two symmetrical chunky sculpted matte-ivory feathered wings, matching Image 2's silhouette. IMPORTANT CHANGE FROM IMAGE 3: Image 3 shows only a long vertical bar with no dot — you MUST replace that bar with a clear raised bright metallic exclamation mark "!" (a shorter vertical bar on top WITH a distinct, prominent round dot cleanly separated underneath it, with a clear gap between the bar and the dot) on the right half of the shield face.

${KEY_RULE}`,
  },
  {
    name: 'ui-tiles',
    extraRefs: ['concept-art/renders/08-ui/ui-buttons-main.webp'],
    slots: [
      {
        sprite: 's_button_twitter',
        cell: [48, 164, 400, 440],
        cardScale: 4.0,
        cardGuide: 'x-tile',
        fit: 'painted',
      },
      {
        sprite: 's_button_sound',
        frame: 0,
        cell: [488, 164, 400, 440],
        cardScale: 4.0,
        customSize: [48, 48],
        cardGuide: 'sound-on',
        fit: 'painted',
      },
      {
        sprite: 's_button_sound',
        frame: 1,
        cell: [928, 164, 400, 440],
        cardScale: 4.0,
        customSize: [48, 48],
        cardGuide: 'sound-off',
        fit: 'painted',
      },
    ],
    prompt: `${STYLE}

Image 1 is the game's approved 3D wood-graffiti title logo, passed as the style and material reference.
Image 2 is a layout card showing three square icon-button tiles side by side on a flat green backdrop: left is the X (x.com) share button, middle is the Music ON button (beamed eighth notes), right is the Music OFF / muted button (beamed eighth notes crossed out by a bold diagonal red slash).
Image 3 shows the game's other remade painted-wood buttons ("PLAY", "SCOREBOARD", "BACK TO MAIN MENU") so all three tiles match the exact same satin charcoal-black painted-wood plaque material, bevel width, subtle broad wood grain, warm worn top-right bevel rim, and crimson-red painted-wood accent.

Remake all three square icon tiles of Image 2 in their EXACT positions, EXACT identical square size, and EXACT soft rounded-square silhouette:
- SHARED TILE BASE (identical across all three tiles): a chunky rounded-square bevelled tile sawn from thick wood and painted rich satin charcoal-black (matching "SCOREBOARD" and "BACK TO MAIN MENU" in Image 3: deep satin charcoal #282625 with faint horizontal broad wood grain, soft slightly hand-cut rounded corners, a warm worn tan-gold bevelled inner/outer edge highlight along the upper-right catching the warm sun, and deep charcoal-brown thickness along the bottom-left). Keep all three tiles the EXACT same square size and front-on alignment. No bolts, no nails, no extra borders, no glow and no drop shadows onto the green backdrop.
1. Left (X share tile): centered on the charcoal painted-wood tile is the iconic bold X (x.com) logo mark, carved as raised chunky bevelled warm cream-white painted wood (matching the cream-white letters of Image 3): specifically the distinctive two-stroke X mark of Image 2 — a wider hollow diagonal band from top-left to bottom-right (two parallel cream-white diagonal bars joined by flat top and bottom caps with dark charcoal tile showing clearly inside the narrow diagonal opening) crossed by a crisp solid cream-white diagonal bar from bottom-left to top-right. Keep the X bold, clean, centered, and unmistakable at small game size.
2. Middle (Music ON tile): centered on the identical charcoal painted-wood tile is a bold, chunky, raised warm cream-white painted-wood double eighth-note music icon (matching Image 2: two solid rounded note heads at the bottom connected by two thick vertical stems joined across the top by a chunky slanted beam, softly bevelled in warm cream-white wood with warm upper-right light). Clean, cheerful, and crisp at 48px game size.
3. Right (Music OFF / muted tile): on the identical charcoal painted-wood tile, the exact same double eighth-note music icon in the exact same position, painted in a visibly muted, dimmer warm stone-grey/taupe wood (#8e8478, clearly lower contrast than the bright cream-white notes on the middle tile), crossed cleanly from upper-left to lower-right by ONE single bold, chunky, raised crimson-red painted-wood diagonal slash bar (matching Image 2: a single diagonal slash bar — NOT an X! — painted rich crimson red with a raised warm cream-white bevel rim matching "PLAY" and Image 1) so both the musical notes and the mute slash read clearly at a glance on a phone screen.

${KEY_RULE}`,
  },
  {
    name: 'ui-tiles-fullscreen',
    extraRefs: ['concept-art/renders/08-ui/ui-tiles.webp'],
    slots: [
      {
        sprite: 's_button_fullscreen',
        frame: 0,
        cell: [268, 164, 400, 440],
        cardScale: 4.0,
        customSize: [48, 48],
        cardGuide: 'fullscreen-enter',
        fit: 'painted',
      },
      {
        sprite: 's_button_fullscreen',
        frame: 1,
        cell: [708, 164, 400, 440],
        cardScale: 4.0,
        customSize: [48, 48],
        cardGuide: 'fullscreen-exit',
        fit: 'painted',
      },
    ],
    prompt: `${STYLE}

Image 1 is the game's approved 3D wood-graffiti title logo, passed as the style and material reference.
Image 2 is a layout card showing two square icon-button tiles side by side on a flat green backdrop: left is the ENTER FULL SCREEN button (four corner brackets in the four corners of the tile, each bracket's corner pointing outward), right is the EXIT FULL SCREEN button (four corner brackets gathered around the centre of the tile, each bracket's corner pointing inward toward the centre).
Image 3 shows the game's other remade square icon tiles (X share, music on, music off). Both new tiles must be the exact same tile as those: same satin charcoal-black painted-wood plaque material, same size, same soft rounded-square silhouette, same bevel width, same subtle broad wood grain, same warm worn top-right bevel rim, and the same raised warm cream-white painted-wood icon style as the music notes.

Remake both square icon tiles of Image 2 in their EXACT positions, EXACT identical square size, and EXACT soft rounded-square silhouette:
- SHARED TILE BASE (identical across both tiles, and identical to the tiles of Image 3): a chunky rounded-square bevelled tile sawn from thick wood and painted rich satin charcoal-black (deep satin charcoal #282625 with faint horizontal broad wood grain, soft slightly hand-cut rounded corners, a warm worn tan-gold bevelled edge highlight along the upper-right catching the warm sun, and deep charcoal-brown thickness along the bottom-left). No bolts, no nails, no extra borders, no glow and no drop shadows onto the green backdrop.
1. Left (ENTER FULL SCREEN tile): four chunky raised warm cream-white painted-wood L-shaped corner brackets, one in each corner of the tile face, each bracket's right-angle corner pointing OUTWARD toward the tile's own corner, with the open dark charcoal tile face clearly visible in the middle. Exactly four separate brackets, identical in size and thickness, arranged symmetrically.
2. Right (EXIT FULL SCREEN tile): the same four chunky raised warm cream-white painted-wood L-shaped brackets, now gathered close around the centre of the tile, each bracket's right-angle corner pointing INWARD toward the centre of the tile (the mirror of the left tile's arrangement), with a small clear gap of dark charcoal between them. Exactly four separate brackets, identical in size and thickness, arranged symmetrically.
Both icons must be bold, clean, centred and unmistakable at 48px game size on a phone screen.

${KEY_RULE}`,
  },
  {
    name: 'ui-hud-panels',
    slots: [
      { sprite: 's_hud_score', cell: [20, 20, 820, 400], cardScale: 2.7, fit: 'hang-top', trimTop: 0.33 },
      { sprite: 's_hud_monsters', cell: [870, 20, 486, 400], cardScale: 2.3, fit: 'corner-tr' },
      {
        sprite: 's_tutorial_line',
        cell: [20, 460, 1336, 280],
        cardScale: 1.12,
        cardScaleY: 3.5,
        fit: 'stretch',
      },
    ],
    prompt: `${STYLE}

Image 1 is the game's approved 3D wood-graffiti title logo, passed as the style and material reference.
Image 2 is a layout card showing three original 2009 HUD pieces on a flat green backdrop: top-left is a wide, slim hanging wooden score signboard, top-right is a corner black paint splat for the kill counter, and bottom is a long horizontal brush-stroke divider line.

Remake all three pieces of Image 2 in their exact positions and STRICT proportions:
1. Top-left (Hanging wooden score signboard): a charming, wide, SLIM wooden signboard built from warm painted crate wood (broad painted wood grain, rich warm chestnut-brown wood (#7d4a26) with warm tan top-right bevel highlights (#b87b44) and deep umber underside (#452412)). STRICTLY MATCH IMAGE 2'S WIDE 3:1 OVERALL ASPECT RATIO — DO NOT make the board taller or boxier than Image 2! The horizontal wooden sign face itself is very wide and low (about 4.7 times wider than it is tall, composed of 2 to 3 slim horizontal rustic planks with a slightly chipped right end, keeping a clean smooth wood face so score numbers placed across its full width are easy to read). It hangs from two thin straight vertical wooden posts rising from its top edge (the posts take up the top one-third of the total height, and the horizontal board takes up the bottom two-thirds, exactly like Image 2) at the EXACT horizontal positions shown in Image 2 (keep the open empty space at the far left above the board clear, because the pause button sits there). No text or numbers on the board.
2. Top-right (Kill counter charcoal splat): a thick ragged splat sawn from satin charcoal-black painted wood (the EXACT material and look of the charcoal splat backplate in Image 1: rich satin charcoal-black (#262524), subtle lighter warm-grey worn bevel edge, three or four small round black/charcoal satellite droplets near its lower-left edge), keeping its flat straight top edge and flat straight right edge flush like Image 2 so it anchors cleanly into the top-right corner of the screen. Keep the upper-right body solid dark charcoal so white score digits read sharply on top of it. No text or numbers on it.
3. Bottom (Horizontal tutorial divider line): a single continuous horizontal hand-painted streak spanning the full width shown in Image 2 — a chunky, slightly organic rough brush-stroke band of bright warm cream-white paint down the middle with a crisp, slightly ragged satin charcoal-black painted border above and below it, tapering slightly at the very ends, staying straight and horizontal all the way across.

${KEY_RULE}`,
  },
  {
    name: 'ui-digits',
    slots: [
      { sprite: 's_font_score', frame: 0, cell: [28, 24, 252, 350], cardScale: 4.5, fit: 'digit' },
      { sprite: 's_font_score', frame: 1, cell: [292, 24, 252, 350], cardScale: 4.5, fit: 'digit' },
      { sprite: 's_font_score', frame: 2, cell: [556, 24, 252, 350], cardScale: 4.5, fit: 'digit' },
      { sprite: 's_font_score', frame: 3, cell: [820, 24, 252, 350], cardScale: 4.5, fit: 'digit' },
      { sprite: 's_font_score', frame: 4, cell: [1084, 24, 252, 350], cardScale: 4.5, fit: 'digit' },
      { sprite: 's_font_score', frame: 5, cell: [28, 394, 252, 350], cardScale: 4.5, fit: 'digit' },
      { sprite: 's_font_score', frame: 6, cell: [292, 394, 252, 350], cardScale: 4.5, fit: 'digit' },
      { sprite: 's_font_score', frame: 7, cell: [556, 394, 252, 350], cardScale: 4.5, fit: 'digit' },
      { sprite: 's_font_score', frame: 8, cell: [820, 394, 252, 350], cardScale: 4.5, fit: 'digit' },
      { sprite: 's_font_score', frame: 9, cell: [1084, 394, 252, 350], cardScale: 4.5, fit: 'digit' },
    ],
    prompt: `${STYLE}

Image 1 is the game's approved 3D wood-graffiti title logo, passed for the hand-cut painted-wood look and bevelled chunky forms.
Image 2 is a layout card showing the ten arcade score digits in two rows on a flat green backdrop: top row 0, 1, 2, 3, 4; bottom row 5, 6, 7, 8, 9.

Remake all ten digits (0, 1, 2, 3, 4 on the top row; 5, 6, 7, 8, 9 on the bottom row) in their exact positions and matching the chunky hand-cut silhouette and width of each digit in Image 2:
- Each digit is a thick, chunky, hand-cut 3D bevelled slab with a BRIGHT NEUTRAL OFF-WHITE / LIGHT CREAM face (#f5f2ec on the lit upper-right face, soft pale neutral shading #dcd6cc on the lower-left bevel) — keep the face very bright and nearly neutral white so the game engine can tint the digits red, blue, green or white cleanly!
- Around and slightly behind every digit is a thick, chunky, rounded bevelled rim/backing in deep satin charcoal (#252322), matching the dark charcoal wood edge of Image 1, so every digit stands out clearly against bright sky, brown wood, and black splats alike.
- Every digit must be unmistakable at small game size (33 pixels tall): clear open counters inside 0, 4, 6, 8, 9, crisp flat foot on 1 and 2, open curves on 3 and 5, clean diagonal on 7. Keep all ten digits matching in height, stroke thickness, bevel depth, and lighting.

${KEY_RULE}`,
  },
  {
    name: 'ui-texts',
    slots: [
      {
        sprite: 's_text_swipe',
        cell: [20, 16, 1336, 232],
        cardScale: 2.55,
        cardGlyphScale: 0.89,
        fit: 'painted',
      },
      {
        sprite: 's_text_punch',
        cell: [20, 268, 1336, 232],
        cardScale: 2.7,
        cardGlyphScale: 0.87,
        fit: 'painted',
      },
      {
        sprite: 's_text_kick',
        cell: [20, 520, 1336, 232],
        cardScale: 2.7,
        cardGlyphScale: 0.86,
        fit: 'painted',
      },
    ],
    prompt: `${STYLE}

Image 1 is the game's approved 3D wood-graffiti title logo, passed as the style and material reference.
Image 2 is a layout card showing three original 2009 two-line floating tutorial text banners stacked vertically on a flat green backdrop, with slightly wider letter spacing to leave exact room for the 3D wood bevel and dark back-rim.

Remake all three two-line text banners of Image 2 in their exact positions, line breaks, and EXACT wording (NO wooden plaque behind them — standalone bevelled lettering floating cleanly on the pure green backdrop):
CRITICAL PROPORTION RULE: Trace directly over every letter of Image 2 at its EXACT position and spacing so the finished 3D bevelled letters match the exact wide aspect ratios (6.0:1, 5.5:1, and 5.6:1):
- Keep the exact open letter spacing and word spacing shown in Image 2 (do NOT squeeze letters closer together!).
- Use clean, bold warm cream-white painted-wood arcade capitals with subtle bevel and warm upper-right highlight.
- Use a crisp, SLEEK, COMPACT dark charcoal-brown back-rim around every letter (tight enough that it does NOT droop far below the bottom of each line or bloat the total height).

1. Top ("SWIPE LEFT AND RIGHT" / "TO MOVE"): exact 6.0:1 wide two-line block — Line 1: "SWIPE LEFT AND RIGHT", Line 2: "TO MOVE".
2. Middle ("TAP ABOVE THE LINE" / "TO PUNCH ENEMIES"): exact 5.5:1 wide two-line block — Line 1: "TAP ABOVE THE LINE", Line 2: "TO PUNCH ENEMIES".
3. Bottom ("TAP BELOW THE LINE" / "TO KICK ENEMIES"): exact 5.6:1 wide two-line block — Line 1: "TAP BELOW THE LINE", Line 2: "TO KICK ENEMIES".

TYPOGRAPHY: Double-check every single letter of all three banners so there are ZERO typos, ZERO missing letters, and ZERO extra words. Use one consistent clean hand-cut arcade capital lettering family across all three.

${KEY_RULE}`,
  },
  {
    name: 'ui-banners',
    extraRefs: ['concept-art/renders/08-ui/ui-buttons-main.webp'],
    slots: [
      {
        sprite: 's_button_tutorial',
        cell: [20, 24, 1336, 200],
        cardScale: 4.5,
        cardGlyphScale: 0.75,
        cardBarScaleY: 0.78,
        fit: 'painted',
      },
      {
        sprite: 's_text_sharescore',
        cell: [20, 260, 1336, 180],
        cardScale: 5.5,
        cardGlyphScale: 0.68,
        fit: 'painted',
      },
      {
        sprite: 's_text_paused',
        cell: [20, 480, 744, 264],
        cardScale: 2.95,
        cardGlyphScale: 0.91,
        fit: 'painted',
      },
      { sprite: 's_bonus', cell: [804, 480, 552, 264], cardScale: 3.9, fit: 'painted' },
    ],
    prompt: `${STYLE}

Image 1 is the game's approved 3D wood-graffiti title logo, passed as the style and material reference.
Image 2 is a layout card showing four UI banners/badges on a flat green backdrop: top is a VERY THIN, VERY WIDE dark "PLAY WITH TUTORIAL" button bar, second row is a SMALL, SHORT, ULTRA-WIDE widely-spaced single-line "SHARE YOUR SCORE:" caption, bottom-left is wide-spaced "PAUSED" text, bottom-right is the "BONUS" popup text.
Image 3 shows the game's other remade painted-wood buttons ("PLAY", "SCOREBOARD", "BACK TO MAIN MENU") so the top button matches the exact same wooden plaque material family.

Remake all four elements of Image 2 in their EXACT positions and STRICTLY matching each element's exact outer proportions in Image 2:
1. Top ("PLAY WITH TUTORIAL"): a VERY SLIM, VERY WIDE horizontal bevelled wooden bar plaque in warm slate-charcoal painted wood (matching the charcoal wood plaque family of Image 3, slightly lighter warm slate-charcoal so it feels secondary, subtle broad wood grain, slim warm worn bevel border, soft rounded corners). STRICTLY match the exact ultra-slim height and full left-to-right width of the thin dark horizontal bar in Image 2 (final rendered bar MUST be ~9:1 wide, NOT 7.5:1 or 8:1 — keep the wooden top/bottom bevel VERY thin so the bar stays razor-slim!). Keep the raised cream-white capitals "PLAY WITH TUTORIAL" at the exact modest letter height and wide letter spacing shown in Image 2, with comfortable wooden margin on left and right ends.
2. Second row ("SHARE YOUR SCORE:"): standalone bevelled lettering floating directly on the green backdrop (NO plaque behind it) — a SMALL, SHORT, ULTRA-WIDE caption in crisp warm cream-white painted-wood capitals "SHARE YOUR SCORE:" (including the colon ":" at the end). CRITICAL: Look closely at how SHORT the letters are and how WIDE the empty green gaps between every letter are in Image 2! Trace directly over each small white letter at its EXACT small height and wide spacing — DO NOT enlarge the letters taller or wider to close up the green spaces between letters! Keep generous green space between every letter and a uniform, THIN, crisp dark charcoal-brown back-rim around every letter all the way through "SCORE:" so the finished text lands at exact 15.5:1 aspect ratio and reads crisply at 15px height over dark orange rocks.
3. Bottom-left ("PAUSED"): standalone bold hand-cut red painted-wood capitals "PAUSED" floating directly on the green backdrop (NO plaque behind it), matching the rich crimson red painted wood with faint grain, chunky raised cream-white bevelled rim, and a crisp COMPACT dark charcoal-black back-rim matching Image 1 and "BONUS". Keep the letters centered on the exact wide-spaced positions of Image 2 so the finished 6-letter word stays wide at exact 4.6:1 aspect ratio.
4. Bottom-right ("BONUS"): standalone wood-graffiti popup word "BONUS" (5 letters: B, O, N, U, S) rebuilt in the exact red-with-cream-rim painted-wood style of Image 1 — bold, slightly bouncy hand-cut red painted-wood capitals with raised cream-white rims and a VERY TIGHT, SLEEK, thin contoured dark charcoal-black wooden outline hugging the letters closely (especially thin on the top and bottom edges, with slightly wider horizontal breathing room across B-O-N-U-S so the finished silhouette is strictly 3.26:1 wide and never boxy!).

TYPOGRAPHY: Double-check every single letter of all four items so there are ZERO typos, ZERO missing letters, and ZERO extra words. No glow and no drop shadows onto the green backdrop.

${KEY_RULE}`,
  },
  {
    name: 'ui-hands',
    slots: [
      { sprite: 's_hand_swipe_left', cell: [16, 24, 434, 720], cardScale: 1.85, fit: 'hand' },
      { sprite: 's_hand_swipe_right', cell: [466, 24, 446, 720], cardScale: 1.85, fit: 'hand' },
      { sprite: 's_hand_tap', cell: [928, 24, 432, 720], cardScale: 1.65, fit: 'hand' },
    ],
    prompt: `${STYLE}

Image 1 is the game's approved 3D wood-graffiti title logo, passed for the warm stylized toy-like 3D look, bevelled red-and-cream accents, and warm upper-right lighting.
Image 2 is a layout card showing three original 2009 tutorial touch-gesture hand icons on a flat green backdrop: left is a hand swiping left along a curved arrow, middle is a hand swiping right along a curved arrow, right is a hand tapping a circle target ring.

Remake all three tutorial hand icons of Image 2 in their exact positions, orientations, fingertip placements, and silhouettes:
- THE HAND (consistent across all three): a smooth, chunky, stylized 3D cartoon gloved hand in warm matte ivory-cream (#f2eadb lit upper-right, soft warm beige-taupe shadow #cfc4b0 on the underside — never pure white, never grey, no black ink outlines), with soft rounded cartoon fingers pointing with the index finger, matching the exact pose and angle of each hand in Image 2. Keep the flat bottom wrist edge on the two swipe hands (left and middle) and the rounded wrist on the tap hand (right), just as in Image 2.
- THE ARROWS & TAP RING: replace the flat white arrows and tap circle of Image 2 with chunky, bevelled 3D painted-wood / glossy toy accents matching Image 1 — bold glossy red (#c2201c) with a raised warm cream-white bevelled rim!
  1. Left: the curved swipe arrow behind the fingertip points LEFT, matching the exact curve and arrowhead position of Image 2.
  2. Middle: the curved swipe arrow behind the fingertip points RIGHT, matching the exact curve and arrowhead position of Image 2.
  3. Right: the circular tap target ring sits right around the pointing fingertip at the upper-left, matching the exact ring position and size of Image 2.

${KEY_RULE}`,
  },
  {
    // The touch thumbstick (not in the Original): a horizontal track under the thumb, the knob that
    // follows the thumb, the tutorial hand that holds the knob, and the tutorial banner that asks
    // the player to keep the thumb down. Playtests showed the swipe hands taught a flick.
    name: 'ui-stick',
    extraRefs: [
      'concept-art/renders/08-ui/ui-texts.webp',
      'concept-art/renders/08-ui/ui-hands.webp',
      'concept-art/renders/08-ui/ui-keys.webp',
    ],
    slots: [
      {
        sprite: 's_text_slide_hold',
        cell: [20, 16, 1336, 232],
        cardScale: 2.55,
        customSize: [427, 71],
        cardGuide: 'text-slide-hold',
        fit: 'painted',
      },
      {
        sprite: 's_stick_base',
        cell: [20, 280, 620, 470],
        cardScale: 3.6,
        customSize: [160, 52],
        cardGuide: 'stick-base',
        fit: 'painted',
      },
      {
        sprite: 's_stick_knob',
        cell: [660, 280, 300, 470],
        cardScale: 3.6,
        customSize: [60, 60],
        cardGuide: 'stick-knob',
        fit: 'painted',
      },
      {
        sprite: 's_hand_hold',
        cell: [980, 280, 376, 470],
        cardScale: 1.4,
        customSize: [212, 216],
        customOrigin: [12, 14],
        cardSprite: 's_hand_tap',
        fit: 'painted',
      },
    ],
    prompt: `${STYLE}

Image 1 is the game's approved 3D wood-graffiti title logo, passed as the style and material reference.
Image 2 is a layout card showing four touch-control pieces on a flat green backdrop: a two-line text banner across the top, and below it, from left to right, a wide horizontal pill-shaped track with a small arrowhead at each end, a round thumb knob, and a pointing hand.
Image 3 shows the game's existing remade touch tutorial text banners: match its EXACT lettering style, warm cream-white painted-wood face, bevel thickness, warm upper-right sunlight, tight dark charcoal-brown back-rim and letter proportions.
Image 4 shows the game's existing remade tutorial hands: match its EXACT hand.
Image 5 shows the game's remade keyboard keycaps: the satin charcoal-black wood (top row) and the glossy crimson-red wood with cream-white rim (bottom row) are the materials of the track and the knob.

Remake all four pieces of Image 2 in their EXACT positions and proportions:
1. Top banner: standalone bevelled lettering floating cleanly on the green backdrop (NO plaque behind it), two lines with this EXACT wording: Line 1: "SLIDE AND HOLD", Line 2: "TO MOVE". Same lettering as Image 3.
2. Bottom-left, the TRACK: a chunky, flat, wide horizontal pill-shaped slot carved from thick satin charcoal-black painted wood (#282625, faint broad grain, warm worn tan-gold bevel along the upper-right rim, slightly recessed darker inner groove along its length), seen straight on from the front. At each rounded end sits one small bold raised warm cream-white arrowhead: the left one points LEFT, the right one points RIGHT. Keep the middle of the track empty. Keep the exact wide 3:1 pill silhouette of Image 2.
3. Bottom-middle, the KNOB: a chunky round thumb knob seen straight on from the front, a glossy crimson-red (#c2201c) painted-wood disc with a raised warm cream-white bevelled rim and a soft shallow dimple in its centre where a thumb rests, lit from the upper right. Perfectly round.
4. Bottom-right, the HAND: the exact smooth chunky stylized 3D cartoon hand of Image 4 (warm matte ivory-cream #f2eadb lit upper-right, soft warm beige-taupe shadow #cfc4b0, never pure white, never grey, no black ink outlines, rounded wrist cuff), in the exact pose and angle of the hand in Image 2, pressing down with the tip of its pointing index finger at the upper-left. IMPORTANT: draw NO ring, NO circle and NO target around the fingertip: only the hand itself.

TYPOGRAPHY: Double-check every letter of the banner so there are ZERO typos, ZERO missing letters and ZERO extra words: exactly "SLIDE AND HOLD" and "TO MOVE". No glow and no drop shadows onto the green backdrop.

${KEY_RULE}`,
  },
  {
    // The Thumbstick's reminder, shown when a player lets go of a run with a quick flick. A job of
    // its own, so the approved `ui-stick` sheet never has to be drawn again.
    name: 'ui-stick-hint',
    extraRefs: ['concept-art/renders/08-ui/ui-stick.webp'],
    slots: [
      {
        sprite: 's_text_hold_thumb',
        cell: [20, 268, 1336, 232],
        cardScale: 2.55,
        customSize: [427, 71],
        cardGuide: 'text-hold-thumb',
        fit: 'painted',
      },
    ],
    prompt: `${STYLE}

Image 1 is the game's approved 3D wood-graffiti title logo, passed as the style and material reference.
Image 2 is a layout card showing one two-line text banner in the middle of a flat green backdrop.
Image 3 shows the game's existing remade touch-control pieces, with the banner "SLIDE AND HOLD / TO MOVE" at the top: match that banner's EXACT lettering style, warm cream-white painted-wood face, bevel thickness, warm upper-right sunlight, tight dark charcoal-brown back-rim and letter proportions.

Remake the banner of Image 2 in its exact position and line breaks, as standalone bevelled lettering floating cleanly on the green backdrop (NO plaque behind it), with this EXACT wording: Line 1: "HOLD YOUR THUMB DOWN", Line 2: "TO KEEP RUNNING". Both lines use the SAME letter height and the same stroke weight, and keep the modest size of the letters in Image 2: the banner fills only the middle band of the picture, with wide flat green above and below it. Line 2 is shorter than line 1 because it has fewer letters, never because its letters are bigger. Draw nothing else: no hand, no track, no knob.

TYPOGRAPHY: Double-check every letter so there are ZERO typos, ZERO missing letters and ZERO extra words: exactly "HOLD YOUR THUMB DOWN" and "TO KEEP RUNNING". No glow and no drop shadows onto the green backdrop.

${KEY_RULE}`,
  },
  {
    name: 'ui-keys',
    extraRefs: [
      'concept-art/renders/08-ui/ui-tiles.webp',
      'concept-art/renders/08-ui/ui-buttons-main.webp',
    ],
    slots: [
      {
        sprite: 's_key_left',
        frame: 0,
        cell: [24, 24, 314, 350],
        cardScale: 3.4,
        customSize: [84, 84],
        cardGuide: 'key-left-up',
        fit: 'painted',
      },
      {
        sprite: 's_key_right',
        frame: 0,
        cell: [362, 24, 314, 350],
        cardScale: 3.4,
        customSize: [84, 84],
        cardGuide: 'key-right-up',
        fit: 'painted',
      },
      {
        sprite: 's_key_s',
        frame: 0,
        cell: [700, 24, 314, 350],
        cardScale: 3.4,
        customSize: [84, 84],
        cardGuide: 'key-s-up',
        fit: 'painted',
      },
      {
        sprite: 's_key_d',
        frame: 0,
        cell: [1038, 24, 314, 350],
        cardScale: 3.4,
        customSize: [84, 84],
        cardGuide: 'key-d-up',
        fit: 'painted',
      },
      {
        sprite: 's_key_left',
        frame: 1,
        cell: [24, 394, 314, 350],
        cardScale: 3.4,
        customSize: [84, 84],
        cardGuide: 'key-left-down',
        fit: 'painted',
      },
      {
        sprite: 's_key_right',
        frame: 1,
        cell: [362, 394, 314, 350],
        cardScale: 3.4,
        customSize: [84, 84],
        cardGuide: 'key-right-down',
        fit: 'painted',
      },
      {
        sprite: 's_key_s',
        frame: 1,
        cell: [700, 394, 314, 350],
        cardScale: 3.4,
        customSize: [84, 84],
        cardGuide: 'key-s-down',
        fit: 'painted',
      },
      {
        sprite: 's_key_d',
        frame: 1,
        cell: [1038, 394, 314, 350],
        cardScale: 3.4,
        customSize: [84, 84],
        cardGuide: 'key-d-down',
        fit: 'painted',
      },
    ],
    prompt: `${STYLE}

Image 1 is the game's approved 3D wood-graffiti title logo, passed as the style and material reference.
Image 2 is a layout card showing eight chunky square keyboard keycaps arranged in 2 rows of 4 on a flat green backdrop:
- Top row (UNPRESSED / RAISED keys): Left Arrow (←), Right Arrow (→), letter "S", letter "D".
- Bottom row (PRESSED / HELD DOWN keys): Left Arrow (←), Right Arrow (→), letter "S", letter "D".
Image 3 shows the game's remade charcoal painted-wood square icon tiles; Image 4 shows the game's crimson-red and charcoal painted-wood buttons ("PLAY", "SCOREBOARD") so these keycaps match the exact same wood-graffiti material family.

Remake all eight keyboard keycaps of Image 2 in their EXACT grid positions, EXACT identical square footprint width, and front-on slightly top-down arcade keycap view:
- TOP ROW — UNPRESSED / RAISED KEYCAPS (all 4 share the exact same wooden keycap base): chunky 3D bevelled square keyboard keycaps carved from thick wood and painted rich satin charcoal-black (matching Image 3: deep satin charcoal #282625 with faint horizontal broad wood grain, soft slightly hand-cut rounded corners, warm worn tan-gold bevel highlight along the upper-right rim, and a visible thick dark charcoal-brown lower skirt/wall at the bottom showing the key is standing up unpressed). Centered cleanly on each key face is its bold, chunky, raised warm cream-white painted-wood symbol:
  1. Top-left: bold chunky LEFT-pointing arrow (←).
  2. Top-second: bold chunky RIGHT-pointing arrow (→) — exact mirror of the left arrow.
  3. Top-third: bold chunky capital letter "S".
  4. Top-right: bold chunky capital letter "D".
- BOTTOM ROW — PRESSED / DOWN KEYCAPS (all 4 share the exact same pressed wooden keycap style): the exact same four keys pressed firmly down — painted rich glossy crimson-red wood (matching "PLAY" in Image 4 and Image 1: rich crimson red #c2201c with faint broad wood grain, raised warm cream-white bevelled inner border rim catching the upper-right sun, and a visibly SHORTER compressed deep dark-red bottom edge showing the keycap is pushed down). Centered cleanly on each red key face is the exact same bold, chunky, raised warm cream-white painted-wood symbol:
  5. Bottom-left: bold chunky LEFT-pointing arrow (←).
  6. Bottom-second: bold chunky RIGHT-pointing arrow (→).
  7. Bottom-third: bold chunky capital letter "S".
  8. Bottom-right: bold chunky capital letter "D".

CONSISTENCY: Keep all eight keycaps crisp, chunky, and super legible at 84px game size. No extra icons, no bolts or nails, no glow, no drop shadows onto the green backdrop. Double-check that every arrow points the exact right direction and the letters are strictly "S" and "D" with ZERO typos.

${KEY_RULE}`,
  },
  {
    name: 'ui-texts-keyboard',
    extraRefs: ['concept-art/renders/08-ui/ui-texts.webp'],
    slots: [
      {
        sprite: 's_text_move_keys',
        cell: [20, 16, 1336, 232],
        cardScale: 2.55,
        customSize: [427, 71],
        cardGuide: 'text-move-keys',
        fit: 'painted',
      },
      {
        sprite: 's_text_punch_key',
        cell: [20, 268, 1336, 232],
        cardScale: 2.7,
        customSize: [357, 65],
        cardGuide: 'text-punch-key',
        fit: 'painted',
      },
      {
        sprite: 's_text_kick_key',
        cell: [20, 520, 1336, 232],
        cardScale: 2.7,
        customSize: [365, 65],
        cardGuide: 'text-kick-key',
        fit: 'painted',
      },
    ],
    prompt: `${STYLE}

Image 1 is the game's approved 3D wood-graffiti title logo, passed as the style and material reference.
Image 2 is a layout card showing three two-line floating keyboard tutorial text banners stacked vertically on a flat green backdrop.
Image 3 shows the game's existing remade touch tutorial text banners ("SWIPE LEFT AND RIGHT / TO MOVE", "TAP ABOVE THE LINE / TO PUNCH ENEMIES", "TAP BELOW THE LINE / TO KICK ENEMIES") — match Image 3's EXACT lettering style, exact warm cream-white painted-wood face, exact bevel thickness, exact warm upper-right sunlight, exact tight dark charcoal-brown back-rim, and exact letter proportions!

Remake all three two-line text banners of Image 2 in their exact positions, line breaks, and EXACT wording (NO wooden plaque behind them — standalone bevelled lettering floating cleanly on the pure green backdrop):
1. Top: Line 1: "PRESS LEFT AND RIGHT", Line 2: "TO MOVE".
2. Middle: Line 1: "PRESS S", Line 2: "TO PUNCH ENEMIES".
3. Bottom: Line 1: "PRESS D", Line 2: "TO KICK ENEMIES".

TYPOGRAPHY: Double-check every single letter of all three banners so there are ZERO typos, ZERO missing letters, and ZERO extra words. Match Image 3's exact font family, stroke weight, tight uniform letter spacing, and compact dark charcoal-brown back-rim so keyboard and touch tutorials look made by the exact same hand. CRITICAL KERNING RULE: Keep the exact same compact letter spacing on the short top lines "PRESS S" and "PRESS D" as on "TO PUNCH ENEMIES", "TO KICK ENEMIES", and "TO MOVE" — do NOT stretch or spread out the letters of "PRESS S" or "PRESS D" with extra gaps between letters!

${KEY_RULE}`,
  },
  {
    name: 'ui-scoreboard',
    extraRefs: [
      'concept-art/renders/08-ui/ui-buttons-main.webp',
      'concept-art/renders/08-ui/ui-hud-panels.webp',
    ],
    slots: [
      {
        sprite: 's_scoreboard_panel',
        cell: [28, 16, 1320, 572],
        cardScale: 1.55,
        customSize: [816, 356],
        cardGuide: 'scoreboard-panel',
        fit: 'painted',
      },
      {
        sprite: 's_scoreboard_badge',
        cell: [340, 608, 696, 144],
        cardScale: 2.2,
        customSize: [288, 56],
        cardGuide: 'scoreboard-badge',
        fit: 'painted',
      },
    ],
    prompt: `${STYLE}

Image 1 is the game's approved 3D wood-graffiti title logo, passed as the style and material reference.
Image 2 is a layout card showing two custom scoreboard UI pieces on a flat green backdrop: top is a large wide wooden scoreboard frame with an integrated red "SCOREBOARD" header plaque and two side-by-side dark charcoal board panels; bottom is a sleek horizontal wooden score badge plaque.
Image 3 shows the game's remade painted-wood buttons ("PLAY", "SCOREBOARD", "MENU") and Image 4 shows the game's hanging chestnut-wood score signboard so both pieces match the EXACT same painted-wood material family, chestnut wood grain, crimson-red wood with raised cream-white inner border, and satin charcoal-black wood.

Remake both elements of Image 2 in their EXACT positions, EXACT outer proportions, and EXACT layout:
1. Top (Large wooden scoreboard panel): a chunky, hand-crafted arcade signboard built from thick warm painted chestnut wood (matching the hanging score signboard of Image 4: rich chestnut-brown #7d4a26 with subtle broad wood grain, warm sunlit tan-gold top-right bevels #b87b44, deep umber underside #452412, soft slightly hand-cut rounded corners, gentle hand-made charm, NO nails, NO rivets, NO bolts).
   - TOP CENTER HEADER: integrated cleanly into the top center of the wooden frame is a bold raised crimson-red painted-wood header plaque with a raised cream-white inner border rim (matching the exact red plaque style of "PLAY" and "MENU" in Image 3), bearing the raised warm cream-white wooden capitals: "SCOREBOARD" (spelled 100% accurately, centered, clean and super legible).
   - TWO RECESSED BOARD PANELS: inside the chestnut wooden frame are two wide, equal, side-by-side recessed panels (left panel and right panel, separated by a chunky vertical chestnut-wood center beam), made of smooth dark satin charcoal-black painted wood (matching the charcoal wood of "SCOREBOARD" in Image 3: deep satin charcoal #252322 with very faint horizontal wood grain and four very subtle dark plank-seam lines dividing each panel softly into 5 even horizontal row bands). Keep the interior of both dark panels completely clean, dark, and free of any text, numbers, lines, or icons so score rows drawn on top read with maximum contrast!
   - STRICT PROPORTIONS: keep the exact wide ~2.3:1 outer rectangle and exact inner panel openings of Image 2.
2. Bottom (Horizontal big-score badge plaque): a sleek, chunky bevelled wooden nameplate plaque matching the exact wide ~5:1 horizontal rectangle of Image 2 — a warm chestnut-brown bevelled wooden outer frame (matching the scoreboard frame above, with sunlit warm tan-gold upper-right bevel rim) surrounding a clean, smooth recessed satin charcoal-black painted-wood center (#252322). Keep the center completely empty (NO text, NO numbers, NO icons) so a large golden score number drawn on top stands out crisply.

No glow, no drop shadows onto the green backdrop, no extra ornaments, no nails or bolts.

${KEY_RULE}`,
  },
  {
    name: 'ui-prompts-board',
    extraRefs: [
      'concept-art/renders/08-ui/ui-buttons-main.webp',
      'concept-art/renders/08-ui/ui-hud-panels.webp',
    ],
    slots: [
      {
        sprite: 's_prompt_panel',
        cell: [24, 16, 1328, 488],
        cardScale: 1.55,
        customSize: [540, 290],
        cardGuide: 'prompt-panel',
        fit: 'painted',
      },
      {
        sprite: 's_button_leave',
        cell: [24, 528, 424, 220],
        cardScale: 1.9,
        customSize: [194, 84],
        cardGuide: 'btn-leave',
        fit: 'painted',
      },
      {
        sprite: 's_button_ok',
        cell: [476, 528, 424, 220],
        cardScale: 1.9,
        customSize: [194, 84],
        cardGuide: 'btn-ok',
        fit: 'painted',
      },
      {
        sprite: 's_button_cancel',
        cell: [928, 528, 424, 220],
        cardScale: 1.9,
        customSize: [194, 84],
        cardGuide: 'btn-cancel',
        fit: 'painted',
      },
    ],
    prompt: `${STYLE}

Image 1 is the game's approved 3D wood-graffiti title logo, passed as the style and material reference.
Image 2 is a layout card showing four custom in-game prompt UI pieces on a flat green backdrop: top is a large wide wooden signboard panel; bottom row has three buttons left-to-right: "LEAVE" (red), "OK" (red), and "CANCEL" (charcoal).
Image 3 shows the game's existing remade painted-wood buttons ("PLAY", "CONTINUE", "MENU", "SCOREBOARD", "BACK TO MAIN MENU").
Image 4 shows the game's warm painted wooden HUD score signboard.

Remake all four elements of Image 2 in their EXACT positions, proportions, and aspect ratios so they look made by the exact same hand as Images 3 and 4:
1. Top (Prompt signboard panel): a chunky, hand-crafted wide rectangular wooden signboard matching the painted wood family of Images 3 and 4 — built from three or four broad horizontal bevelled planks of rich warm dark-umber / roasted-walnut painted wood (dark enough in the middle so bright cream-white lettering and red buttons pop sharply on top of it, never black, never muddy grey), framed by a chunky slightly worn warm-tan bevelled wooden rim with soft rounded hand-cut corners, subtle broad wood-grain brushwork, warm upper-right sunlight along the top-right bevel, and deep warm-umber thickness along the bottom-left edge. Keep the interior calm and uncluttered with NO text, NO inner box, NO nails, NO rivets, and NO hanging posts!
2. Bottom-left ("LEAVE"): the EXACT same crimson-red painted-wood bevelled rectangular plaque style as "PLAY" and "MENU" in Image 3 (rich crimson red painted wood with faint broad grain, raised cream-white painted inner border rim, soft slightly hand-cut rounded corners, warm lighter red top-right bevel, deep dark-red bottom-left thickness), matching Image 2's exact 2.3:1 wide rectangle. Centered on it in large, bold, raised cream-white wooden capitals: "LEAVE".
3. Bottom-middle ("OK"): the EXACT same crimson-red painted-wood bevelled plaque style as "PLAY" and "LEAVE", matching Image 2's exact 2.3:1 wide rectangle, with large, bold, raised cream-white wooden capitals: "OK".
4. Bottom-right ("CANCEL"): the EXACT same satin charcoal-black painted-wood bevelled plaque style as "SCOREBOARD" and "BACK TO MAIN MENU" in Image 3 (satin charcoal-brown wood with warm worn bevelled edges and faint broad wood grain), matching Image 2's exact 2.3:1 wide rectangle, with bold, raised cream-white wooden capitals: "CANCEL".

TYPOGRAPHY: Every word must be spelled 100% accurately ("LEAVE", "OK", "CANCEL"), cleanly centred inside its plaque, using the exact same bold hand-cut arcade capital font as Image 3. No extra icons, no bolts or nails, no glow and no drop shadows onto the green backdrop.

${KEY_RULE}`,
  },
  {
    name: 'ui-prompts-texts',
    extraRefs: [
      'concept-art/renders/08-ui/ui-banners.webp',
      'concept-art/renders/08-ui/ui-texts.webp',
    ],
    slots: [
      {
        sprite: 's_text_leave_title',
        cell: [24, 24, 1328, 212],
        cardScale: 2.2,
        customSize: [340, 56],
        cardGuide: 'text-leave-title',
        fit: 'painted',
      },
      {
        sprite: 's_text_leave_body',
        cell: [24, 268, 1328, 244],
        cardScale: 2.2,
        customSize: [440, 74],
        cardGuide: 'text-leave-body',
        fit: 'painted',
      },
      {
        sprite: 's_text_your_name',
        cell: [24, 540, 1328, 204],
        cardScale: 2.2,
        customSize: [340, 56],
        cardGuide: 'text-your-name',
        fit: 'painted',
      },
    ],
    prompt: `${STYLE}

Image 1 is the game's approved 3D wood-graffiti title logo, passed as the style and material reference.
Image 2 is a layout card showing three standalone prompt lettering banners stacked vertically on a flat green backdrop: top is "LEAVE GAME?", middle is two lines "ARE YOU SURE?" / "YOUR PROGRESS WILL BE LOST.", bottom is "YOUR NAME IS:".
Image 3 shows the game's remade red-with-cream-rim "PAUSED" lettering.
Image 4 shows the game's remade warm cream-white painted-wood tutorial text banners ("SWIPE LEFT AND RIGHT TO MOVE", etc.).

Remake all three standalone text banners of Image 2 in their EXACT positions, line breaks, and EXACT wording (NO wooden plaque behind them — standalone bevelled painted-wood lettering floating cleanly on the pure green backdrop):
1. Top ("LEAVE GAME?"): standalone bold hand-cut crimson-red painted-wood capitals "LEAVE GAME?" (including the question mark "?") in the EXACT style of "PAUSED" in Image 3 — rich crimson-red painted wood with faint grain, chunky raised warm cream-white bevelled rim, and a crisp compact dark charcoal-brown back-rim.
2. Middle ("ARE YOU SURE?" / "YOUR PROGRESS WILL BE LOST."): standalone two-line bevelled painted-wood arcade capitals in the EXACT style of Image 4 — warm cream-white painted-wood capitals with soft bevel, warm upper-right highlight, and a crisp compact dark charcoal-brown back-rim around every letter. Line 1: "ARE YOU SURE?", Line 2: "YOUR PROGRESS WILL BE LOST." (including the question mark and period).
3. Bottom ("YOUR NAME IS:"): standalone single-line bevelled painted-wood arcade capitals "YOUR NAME IS:" (including the colon ":" at the end) in the EXACT style of Image 4 — warm cream-white painted-wood capitals with soft bevel, warm upper-right highlight, and a crisp compact dark charcoal-brown back-rim around every letter.

TYPOGRAPHY: Double-check every single letter and punctuation mark across all three items so there are ZERO typos, ZERO missing letters, and ZERO extra words. Keep generous pure green space between all three rows so none touch. No glow and no drop shadows onto the green backdrop.

${KEY_RULE}`,
  },
];
