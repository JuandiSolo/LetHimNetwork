import { describe, it, expect } from 'vitest';
import { buildDeskPorts, pcZoom, PC_HEIGHT, PC_PANEL, PC_SCREEN, PC_STRIP, PC_WIDTH } from '../src/game/pcLayout';
import { CABLE_INVENTORY_T1 } from '../src/core/scenario';
import { canConnect } from '../src/core/cables';
import type { PortId } from '../src/core/types';

const inside = (a: { x: number; y: number; w: number; h: number }) =>
  a.x >= 0 && a.y >= 0 && a.x + a.w <= PC_WIDTH && a.y + a.h <= PC_HEIGHT;
const overlaps = (a: typeof PC_SCREEN, b: typeof PC_SCREEN) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('desk layout', () => {
  it('keeps the screen, port strip and panel inside the desk without overlapping', () => {
    for (const area of [PC_SCREEN, PC_STRIP, PC_PANEL]) expect(inside(area)).toBe(true);
    expect(overlaps(PC_SCREEN, PC_STRIP)).toBe(false);
    expect(overlaps(PC_SCREEN, PC_PANEL)).toBe(false);
    expect(overlaps(PC_STRIP, PC_PANEL)).toBe(false);
  });

  it('gives each PC its own NIC, USB and 24 desk jacks', () => {
    for (const [pc, panel] of [['PC-1', 'PP-1'], ['PC-2', 'PP-2']] as const) {
      const ports = buildDeskPorts(pc, 'C');
      expect(ports.filter(p => p.deviceId === pc).map(p => p.portName)).toEqual(['NIC', 'USB']);
      expect(ports.filter(p => p.deviceId === panel).map(p => p.portName))
        .toEqual(Array.from({ length: 24 }, (_, i) => `C${i + 1}`));
    }
  });

  it('click areas do not overlap', () => {
    const ports = buildDeskPorts('PC-1', 'A');
    ports.forEach((a, i) => ports.slice(i + 1).forEach(b => {
      expect(Math.abs(a.x - b.x) >= 12 || Math.abs(a.y - b.y) >= 12).toBe(true);
    }));
  });

  it('allows the data and console cables from the desk ports', () => {
    const ports = buildDeskPorts('PC-1', 'A');
    const id = (portName: string): PortId => {
      const p = ports.find(port => port.portName === portName)!;
      const isPanel = p.deviceId.startsWith('PP-');
      return {
        deviceId: { type: isPanel ? 'patch-panel' : 'pc', logicalRole: p.deviceId, physicalLabel: p.deviceId },
        portName,
        face: isPanel ? 'DESK' : undefined,
      };
    };
    expect(CABLE_INVENTORY_T1.usbEthernet).toBeGreaterThan(0);
    expect(canConnect([], { type: 'straight', endA: id('NIC'), endB: id('A1') }, 'pc').ok).toBe(true);
    expect(canConnect([], { type: 'usbEthernet', endA: id('USB'), endB: id('A2') }, 'pc').ok).toBe(true);
  });

  it('uses whole-number zoom', () => {
    expect(pcZoom(1024, 712)).toBe(3);
    expect(pcZoom(1440, 764)).toBe(4);
    expect(pcZoom(1920, 1020)).toBe(5);
    expect(pcZoom(200, 100)).toBe(1);
  });
});
