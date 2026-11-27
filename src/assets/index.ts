/**
 * Asset access for React and Phaser. Pure data, no framework imports.
 */
import { ASSETS } from './manifest.generated';

export { ASSETS, HARDWARE_PORTS, NINE_SLICE } from './manifest.generated';

export type AssetKey = keyof typeof ASSETS;

/** URL that works both in dev and under the GitHub Pages base path. */
export function assetUrl(key: AssetKey): string {
  return `${import.meta.env.BASE_URL}${ASSETS[key].file}`;
}
