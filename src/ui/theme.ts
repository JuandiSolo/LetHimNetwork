/**
 * Exposes the screen art to CSS as custom properties, so frames and backgrounds follow
 * the asset manifest (base path, edited art and new nine-slice insets included).
 */
import { assetUrl, NINE_SLICE, type AssetKey } from '../assets';

/** Screen pixels per art pixel in the UI frames. */
export const UI_SCALE = 3;
/** The lab is denser than the menus: its frames use a smaller scale. */
export const LAB_UI_SCALE = 2;

const BACKGROUNDS = ['menu', 'entrance', 'whiteboard', 'table_top'] as const;

export function themeVariables(): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [name, { top, right, bottom, left }] of Object.entries(NINE_SLICE)) {
    const sides = [top, right, bottom, left];
    vars[`--ns-${name}`] = `url("${assetUrl(`ui/${name}` as AssetKey)}")`;
    vars[`--ns-${name}-slice`] = sides.join(' ');
    vars[`--ns-${name}-width`] = sides.map(n => `${n * UI_SCALE}px`).join(' ');
    vars[`--ns-${name}-width-lab`] = sides.map(n => `${n * LAB_UI_SCALE}px`).join(' ');
  }
  for (const name of BACKGROUNDS) {
    vars[`--bg-${name}`] = `url("${assetUrl(`backgrounds/${name}`)}")`;
  }
  return vars;
}

export function applyTheme(root: HTMLElement = document.documentElement) {
  for (const [key, value] of Object.entries(themeVariables())) root.style.setProperty(key, value);
}
