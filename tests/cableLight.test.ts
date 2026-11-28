import { describe, it, expect } from 'vitest';
import { LIGHT_CLEARANCE, lightSpot, type Point } from '../src/game/cableLight';

/** Same quadratic curve the lab scenes draw. */
const curve = (a: Point, c: Point, b: Point) =>
  Array.from({ length: 25 }, (_, i) => {
    const t = i / 24, u = 1 - t;
    return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
  });

const apart = (p: Point, q: Point) => Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y));

describe('link light position', () => {
  it('stays in the middle when nothing is in the way', () => {
    const points = curve({ x: 0, y: 0 }, { x: 60, y: 30 }, { x: 120, y: 0 });
    expect(lightSpot(points, [points[0], points[24]])).toBe(points[12]);
  });

  it('moves off the lower plug of a short hanging vertical cable', () => {
    const a = { x: 100, y: 0 }, b = { x: 100, y: 40 };
    const points = curve(a, { x: 100, y: 55 }, b);
    expect(apart(points[12], b)).toBeLessThan(LIGHT_CLEARANCE); // the old position
    const spot = lightSpot(points, [a, b]);
    expect(Math.min(apart(spot, a), apart(spot, b))).toBeGreaterThanOrEqual(LIGHT_CLEARANCE);
  });

  it('sits well inside the gap, away from the port labels', () => {
    const a = { x: 100, y: 0 }, b = { x: 100, y: 40 };
    const spot = lightSpot(curve(a, { x: 100, y: 55 }, b), [a, b]);
    expect(spot.y).toBeGreaterThan(15);
    expect(spot.y).toBeLessThan(25);
  });

  it('avoids a jack the cable passes over', () => {
    const jacks = [{ x: 100, y: 0 }, { x: 100, y: 40 }, { x: 100, y: 80 }];
    const spot = lightSpot(curve(jacks[0], { x: 100, y: 55 }, jacks[2]), jacks);
    for (const jack of jacks) expect(apart(spot, jack)).toBeGreaterThanOrEqual(LIGHT_CLEARANCE);
  });

  it('keeps off the port label above the far end of a long vertical cable', () => {
    const jacks = [{ x: 100, y: 44 }, { x: 100, y: 84 }, { x: 100, y: 125 }];
    const spot = lightSpot(curve(jacks[0], { x: 100, y: 145 }, jacks[2]), jacks);
    for (const jack of jacks) expect(apart(spot, jack)).toBeGreaterThanOrEqual(LIGHT_CLEARANCE);
  });

  it('takes the roomiest point when none is clear', () => {
    const a = { x: 0, y: 0 }, b = { x: 12, y: 0 };
    const spot = lightSpot(curve(a, { x: 6, y: 4 }, b), [a, b]);
    expect(spot.x).toBeCloseTo(6);
  });
});
