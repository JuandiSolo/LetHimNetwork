/**
 * Phaser loading for the generated art manifest.
 * A missing image is reported and skipped, so the mock drawing keeps the game playable.
 */
import type Phaser from 'phaser';
import { ASSETS, assetUrl, type AssetKey } from '../assets';

type Scene = InstanceType<typeof Phaser.Scene>;

export function preloadAssets(scene: Scene) {
  scene.load.on('loaderror', (file: { key: string; url: string }) => {
    console.warn(`[assets] could not load ${file.key} (${file.url})`);
  });
  for (const key of Object.keys(ASSETS) as AssetKey[]) {
    // Only what the lab scenes draw; React screens load their own images.
    if (!key.startsWith('hardware/') && key !== 'backgrounds/pc_desk' && key !== 'backgrounds/cage_room') continue;
    if (!scene.textures.exists(key)) scene.load.image(key, assetUrl(key));
  }
}

/** Adds an image at a whole-number scale. Returns null if the texture is not available. */
export function addSprite(scene: Scene, key: AssetKey, x: number, y: number, scale = 1) {
  if (!scene.textures.exists(key)) return null;
  return scene.add.image(x, y, key).setScale(Math.max(1, Math.round(scale)));
}
