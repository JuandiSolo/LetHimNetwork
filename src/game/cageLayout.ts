/**
 * Physical layout of the cage rack, in art pixels. Pure data: no Phaser imports.
 * Port positions come from the art manifest, so edited art only needs `npm run assets`
 * (and updated coordinates in ports.json if jacks move).
 */
import { HARDWARE_PORTS, ASSETS } from '../assets';
import { getRouterPortNames, panelLetterOf, PHYSICAL_ROUTER_POOL, SWITCH_PORT_COUNT } from '../core/scenario';
import type { PhysicalAssignment } from '../core/types';

export const CAGE_WIDTH = 320;
/** Height of one screen of art; used to pick the close-up zoom. */
export const CAGE_VIEW_HEIGHT = 180;
export const CAGE_JACK_SIZE = 12;

const ITEM_X = 8;
const TITLE_H = 8;
const GAP = 4;

export type HardwareImage = 'patch_panel_cage' | 'cable_organizer' | 'switch_24' | 'router_2900' | 'router_2800';

export interface CagePort {
  deviceId: string;
  portName: string;
  portType: 'ethernet' | 'console' | 'patch';
  /** Jack centre in world coordinates. */
  x: number;
  y: number;
  /** Text drawn next to the jack, and where. */
  /** `plate` draws a light tag behind the text. */
  label: { text: string; x: number; y: number; onDark: boolean; plate?: boolean };
}

export interface CageItem {
  image: HardwareImage;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Device name drawn on a blank label of the sprite, or above it. */
  name?: { text: string; x: number; y: number; onDark: boolean };
  ports: CagePort[];
}

export interface CageLayout {
  width: number;
  height: number;
  items: CageItem[];
}

/** Where each router sprite has its blank labels (local coordinates). */
const ROUTER_LABELS = {
  router_2900: { portY: 4, consoleY: 3, name: { x: 196, y: 36 } },
  router_2800: { portY: 5.5, consoleY: 4.5, name: { x: 196, y: 14 } },
} as const;

function artPort(image: Exclude<HardwareImage, 'cable_organizer'>, id: string) {
  const port = (HARDWARE_PORTS[image].ports as ReadonlyArray<{ id: string; x: number; y: number }>)
    .find(p => p.id === id);
  if (!port) throw new Error(`Port ${id} missing in ${image}`);
  return port;
}

function item(image: HardwareImage, y: number): CageItem {
  const { w, h } = ASSETS[`hardware/${image}`];
  return { image, x: ITEM_X, y, w, h, ports: [] };
}

export function buildCageLayout(pa: PhysicalAssignment): CageLayout {
  const items: CageItem[] = [];
  let y = 2;

  // Patch panels (RACK face), one per PC
  for (const [role, pc] of [['PP-1', 'PC-1'], ['PP-2', 'PC-2']] as const) {
    const letter = panelLetterOf(pc, pa);
    const panel = item('patch_panel_cage', y + TITLE_H);
    panel.name = { text: `PARRILLA ${letter} (${pc})`, x: CAGE_WIDTH / 2, y: y + TITLE_H / 2, onDark: true };
    for (let i = 1; i <= 24; i++) {
      const p = artPort('patch_panel_cage', String(i));
      const px = panel.x + p.x;
      panel.ports.push({
        deviceId: role,
        portName: `${letter}${i}`,
        portType: 'patch',
        x: px,
        y: panel.y + p.y,
        label: { text: `${letter}${i}`, x: px, y: panel.y + 8, onDark: false },
      });
    }
    items.push(panel);
    y = panel.y + panel.h + 2;
  }

  // Cable organizer (decoration)
  const organizer = item('cable_organizer', y + 2);
  items.push(organizer);
  y = organizer.y + organizer.h + GAP;

  // Shared switch
  const sw = item('switch_24', y);
  sw.name = { text: `SWITCH ${pa.switchIds[0]}`, x: sw.x + 79, y: sw.y + 20, onDark: false };
  for (let i = 1; i <= SWITCH_PORT_COUNT; i++) {
    const p = artPort('switch_24', `Eth${i}`);
    const px = sw.x + p.x;
    const topRow = i % 2 === 1;
    sw.ports.push({
      deviceId: 'SW',
      portName: `Eth${i}`,
      portType: 'ethernet',
      x: px,
      y: sw.y + p.y,
      label: { text: String(i), x: px, y: sw.y + (topRow ? 3 : 37), onDark: true },
    });
  }
  items.push(sw);
  y = sw.y + sw.h + GAP;

  // Routers
  for (const role of ['R1', 'R2', 'R3'] as const) {
    const physicalId = pa.routerRoles[role];
    const series = PHYSICAL_ROUTER_POOL.find(r => r.id === physicalId)?.series;
    const image = series === '2800' ? 'router_2800' : 'router_2900';
    const router = item(image, y);
    const labels = ROUTER_LABELS[image];
    router.name = {
      text: `${role} · ${physicalId}`,
      x: router.x + labels.name.x,
      y: router.y + labels.name.y,
      onDark: false,
    };
    const names = getRouterPortNames(physicalId);
    // The two jacks are adjacent: their tags are nudged apart to stay readable
    for (const [portName, nudge] of [[names.wan, -4], [names.lan, 4], [names.console, 0]] as const) {
      const p = artPort(image, portName);
      const isConsole = portName === names.console;
      const px = router.x + p.x;
      router.ports.push({
        deviceId: role,
        portName,
        portType: isConsole ? 'console' : 'ethernet',
        x: px,
        y: router.y + p.y,
        label: {
          text: isConsole ? 'CON' : portName,
          x: px + nudge,
          y: router.y + (isConsole ? labels.consoleY : labels.portY),
          onDark: false,
          plate: true,
        },
      });
    }
    items.push(router);
    y = router.y + router.h + GAP;
  }

  return { width: CAGE_WIDTH, height: y + 2, items };
}

/** Whole-number zoom levels for a viewport, so pixel art is never resampled. */
export function cageZooms(viewW: number, viewH: number, worldH: number) {
  const whole = (n: number) => Math.max(1, Math.floor(n));
  const overview = whole(Math.min(viewW / CAGE_WIDTH, viewH / worldH));
  const closeUp = Math.max(overview, whole(Math.min(viewW / CAGE_WIDTH, viewH / CAGE_VIEW_HEIGHT)));
  return { overview, closeUp };
}

/** Camera centre positions for vertical snapping scroll: first is the top, last the bottom. */
export function cageScrollStops(visibleH: number, worldH: number): number[] {
  // A canvas that has not been sized yet reports 0
  if (visibleH <= 0 || visibleH >= worldH) return [worldH / 2];
  const travel = worldH - visibleH;
  const steps = Math.ceil(travel / (visibleH * 0.75));
  return Array.from({ length: steps + 1 }, (_, i) => visibleH / 2 + (travel * i) / steps);
}
