/**
 * PC desk layout, in art pixels over the 320x180 desk background. Pure data: no Phaser imports.
 * Port positions come from the art manifest.
 */
import { ASSETS, HARDWARE_PORTS } from '../assets';
import type { PcId } from '../core/types';

export const PC_WIDTH = 320;
export const PC_HEIGHT = 180;
/** Screen pixels kept free under the desk for the port information box. */
export const PC_BOTTOM_ROOM = 24;

/** Monitor area of the desk background: clicking it opens the terminal. */
export const PC_SCREEN = { x: 77, y: 29, w: 113, h: 63 };
export const PC_STRIP = { x: 200, y: 82, ...size('hardware/pc_port_strip') };
export const PC_PANEL = { x: 8, y: 130, ...size('hardware/patch_panel_desk') };

export interface DeskPort {
  deviceId: string;
  portName: string;
  portType: 'ethernet' | 'usb' | 'patch';
  /** Jack centre in world coordinates. */
  x: number;
  y: number;
  label: { text: string; x: number; y: number };
}

function size(key: 'hardware/pc_port_strip' | 'hardware/patch_panel_desk') {
  return { w: ASSETS[key].w, h: ASSETS[key].h };
}

function artPort(image: 'pc_port_strip' | 'patch_panel_desk', id: string) {
  const port = (HARDWARE_PORTS[image].ports as ReadonlyArray<{ id: string; x: number; y: number }>)
    .find(p => p.id === id);
  if (!port) throw new Error(`Port ${id} missing in ${image}`);
  return port;
}

/** Ports of one desk: the PC's NIC and USB, and the 24 jacks of its patch panel (DESK face). */
export function buildDeskPorts(pc: PcId, letter: string): DeskPort[] {
  const own = (['NIC', 'USB'] as const).map((name): DeskPort => {
    const p = artPort('pc_port_strip', name);
    const x = PC_STRIP.x + p.x;
    return {
      deviceId: pc,
      portName: name,
      portType: name === 'USB' ? 'usb' : 'ethernet',
      x,
      y: PC_STRIP.y + p.y,
      // Centred on the blank tag above each socket
      label: { text: name, x: x - 0.5, y: PC_STRIP.y + 7.5 },
    };
  });
  const panelRole = pc === 'PC-1' ? 'PP-1' : 'PP-2';
  const panel = Array.from({ length: 24 }, (_, i): DeskPort => {
    const p = artPort('patch_panel_desk', String(i + 1));
    const x = PC_PANEL.x + p.x;
    const name = `${letter}${i + 1}`;
    return {
      deviceId: panelRole,
      portName: name,
      portType: 'patch',
      x,
      y: PC_PANEL.y + p.y,
      label: { text: name, x, y: PC_PANEL.y + 22 },
    };
  });
  return [...own, ...panel];
}

/** Largest whole-number zoom that fits the desk and leaves room for the information box. */
export function pcZoom(viewW: number, viewH: number): number {
  return Math.max(1, Math.floor(Math.min(viewW / PC_WIDTH, (viewH - PC_BOTTOM_ROOM) / PC_HEIGHT)));
}
