import { describe, it, expect } from 'vitest';
import { buildCageLayout, cageScrollStops, cageZooms, CAGE_JACK_SIZE, CAGE_VIEW_HEIGHT } from '../src/game/cageLayout';
import { createPhysicalAssignment, getRouterPortNames, PHYSICAL_SWITCH_POOL } from '../src/core/scenario';

// Enough seeds to draw both router series in every position
const layouts = Array.from({ length: 200 }, (_, seed) => {
  const pa = createPhysicalAssignment(seed);
  return { pa, layout: buildCageLayout(pa) };
});

describe('cage layout', () => {
  it('every switch has 24 ports', () => {
    expect(PHYSICAL_SWITCH_POOL.every(s => s.ports === 24)).toBe(true);
    for (const { layout } of layouts) {
      const names = layout.items.flatMap(i => i.ports).filter(p => p.deviceId === 'SW').map(p => p.portName);
      expect(names).toEqual(Array.from({ length: 24 }, (_, i) => `Eth${i + 1}`));
    }
  });

  it('has two panels of 24 jacks and three ports per router with the right names', () => {
    for (const { pa, layout } of layouts) {
      const ports = layout.items.flatMap(i => i.ports);
      expect(ports.filter(p => p.deviceId.startsWith('PP-'))).toHaveLength(48);
      for (const role of ['R1', 'R2', 'R3'] as const) {
        const { wan, lan, console } = getRouterPortNames(pa.routerRoles[role]);
        expect(ports.filter(p => p.deviceId === role).map(p => p.portName)).toEqual([wan, lan, console]);
      }
    }
  });

  it('click areas stay inside the world and never overlap', () => {
    for (const { layout } of layouts) {
      const ports = layout.items.flatMap(i => i.ports);
      for (const [index, a] of ports.entries()) {
        expect(a.x - 6 >= 0 && a.x + 6 <= layout.width && a.y - 6 >= 0 && a.y + 6 <= layout.height).toBe(true);
        for (const b of ports.slice(index + 1)) {
          const apart = Math.abs(a.x - b.x) >= CAGE_JACK_SIZE || Math.abs(a.y - b.y) >= CAGE_JACK_SIZE;
          expect(apart, `${a.deviceId} ${a.portName} / ${b.deviceId} ${b.portName}`).toBe(true);
        }
      }
    }
  });

  it('devices are stacked without overlapping', () => {
    for (const { layout } of layouts) {
      layout.items.reduce((bottom, item) => {
        expect(item.y).toBeGreaterThanOrEqual(bottom);
        return item.y + item.h;
      }, 0);
    }
  });
});

describe('cage camera', () => {
  it('uses whole-number zoom, with the overview never closer than the close-up', () => {
    for (const [w, h] of [[800, 544], [1280, 664], [1440, 804], [1920, 900], [300, 150]]) {
      const { overview, closeUp } = cageZooms(w, h, 330);
      expect(Number.isInteger(overview) && Number.isInteger(closeUp)).toBe(true);
      expect(overview).toBeGreaterThanOrEqual(1);
      expect(closeUp).toBeGreaterThanOrEqual(overview);
    }
    expect(cageZooms(1280, 720, 330)).toEqual({ overview: 2, closeUp: 4 });
  });

  it('scroll stops cover the whole rack from top to bottom', () => {
    expect(cageScrollStops(400, 330)).toEqual([165]);
    expect(cageScrollStops(0, 330)).toEqual([165]); // canvas not sized yet
    const stops = cageScrollStops(CAGE_VIEW_HEIGHT, 330);
    expect(stops[0]).toBe(CAGE_VIEW_HEIGHT / 2);
    expect(stops[stops.length - 1]).toBe(330 - CAGE_VIEW_HEIGHT / 2);
    stops.slice(1).forEach((s, i) => expect(s - stops[i]).toBeLessThan(CAGE_VIEW_HEIGHT));
  });
});
