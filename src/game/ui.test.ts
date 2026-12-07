import { describe, expect, test } from 'bun:test';
import { resolve } from 'node:path';
import * as THREE from 'three';
import original from './original.json';
import uiManifest from './ui.json';
import { assets } from './assets';
import { art, Batch } from './render';
import { stageNames } from './stage';
import type { Assets } from './types';

const orig = original as Assets;
const ui = uiManifest as {
  scale: number;
  pages: { file: string; w: number; h: number }[];
  sprites: Record<
    string,
    {
      page: number;
      x: number;
      y: number;
      w: number;
      h: number;
      dw: number;
      dh: number;
      ox: number;
      oy: number;
    }[]
  >;
};

const EXPECTED_UI_SPRITES = [
  's_bonus',
  's_btn_facebook',
  's_button_back',
  's_button_continue',
  's_button_highscore',
  's_button_menu',
  's_button_pause',
  's_button_play',
  's_button_tutorial',
  's_button_twitter',
  's_font_score',
  's_hand_swipe_left',
  's_hand_swipe_right',
  's_hand_tap',
  's_hud_monsters',
  's_hud_score',
  's_powerup_bonus_icon',
  's_powerup_shield',
  's_skull',
  's_text_kick',
  's_text_paused',
  's_text_punch',
  's_text_sharescore',
  's_text_swipe',
  's_tutorial_line',
] as const;

describe('remade 2D UI atlas (src/game/ui.json)', () => {
  test('covers all 25 remade UI sprites with exact Original frame counts', () => {
    expect(Object.keys(ui.sprites).sort()).toEqual([...EXPECTED_UI_SPRITES]);
    let totalFrames = 0;
    for (const name of EXPECTED_UI_SPRITES) {
      const spec = orig.sprites[name];
      expect(spec).toBeDefined();
      const frames = ui.sprites[name]!;
      expect(frames.length).toBe(spec!.frames.length);
      totalFrames += frames.length;
    }
    expect(totalFrames).toBe(34);
  });

  test('every packed frame fits within its atlas page and aligns inside Original bounds', async () => {
    const root = resolve(import.meta.dir, '../..');
    expect(ui.pages.length).toBeGreaterThan(0);
    for (const page of ui.pages) {
      expect(await Bun.file(`${root}/public/${page.file}`).exists()).toBe(true);
      expect(page.w).toBeLessThanOrEqual(2048);
      expect(page.h).toBeLessThanOrEqual(2048);
    }

    // scripts/ui-build.ts adds a 2-atlas-px transparent margin around each trimmed frame (~1 game px at 2x).
    const MARGIN_TOLERANCE = 1.5;

    for (const [name, frames] of Object.entries(ui.sprites)) {
      const spec = orig.sprites[name]!;
      for (const [idx, f] of frames.entries()) {
        const page = ui.pages[f.page];
        expect(page).toBeDefined();
        expect(f.x).toBeGreaterThanOrEqual(0);
        expect(f.y).toBeGreaterThanOrEqual(0);
        expect(f.w).toBeGreaterThan(0);
        expect(f.h).toBeGreaterThan(0);
        expect(f.x + f.w).toBeLessThanOrEqual(page!.w);
        expect(f.y + f.h).toBeLessThanOrEqual(page!.h);

        // Drawn quad in Original sprite pixel coordinates: left = originX - ox, top = originY - oy.
        const left = spec.originX - f.ox;
        const top = spec.originY - f.oy;
        const right = left + f.dw;
        const bottom = top + f.dh;

        expect(left).toBeGreaterThanOrEqual(-MARGIN_TOLERANCE);
        expect(top).toBeGreaterThanOrEqual(-MARGIN_TOLERANCE);
        expect(right).toBeLessThanOrEqual(spec.width + MARGIN_TOLERANCE);
        expect(bottom).toBeLessThanOrEqual(spec.height + MARGIN_TOLERANCE);

        if (name === 's_font_score') {
          const metric = orig.digitMetrics[idx]!;
          expect(left).toBeGreaterThanOrEqual(metric.left - MARGIN_TOLERANCE);
          expect(right).toBeLessThanOrEqual(metric.left + metric.width + MARGIN_TOLERANCE);
        }
      }
    }
  });

  test('Batch draws remade UI when useUI is true and falls back to Original when original is true', () => {
    const totalTextures = assets.pages.length + stageNames.length + 1 + art.pages.length + ui.pages.length;
    const textures = Array.from({ length: totalTextures }, () => new THREE.Texture());
    const batch = new Batch(textures);
    batch.useUI = true;

    batch.begin();
    batch.sprite('s_button_play', 0, 100, 100);
    batch.text(42, 200, 50, 'digits');
    batch.end();
    expect(batch.geometry.groups.length).toBe(1);
    expect(batch.geometry.groups[0]!.materialIndex).toBe(1);

    batch.original = true;
    batch.begin();
    batch.sprite('s_button_play', 0, 100, 100);
    batch.text(42, 200, 50, 'digits');
    batch.end();
    expect(batch.geometry.groups.length).toBe(1);
    expect(batch.geometry.groups[0]!.materialIndex).toBe(0);

    batch.dispose();
    textures.forEach((t) => t.dispose());
  });
});
