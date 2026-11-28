/**
 * Where a cable's link light goes: the middle of the cable, unless that covers a
 * jack or a plug. Then the point with most room, so port labels stay readable too.
 * Distances are in art pixels.
 */
export interface Point {
  x: number;
  y: number;
}

/**
 * Closer than this to a jack on both axes, the light covers the jack, its plug or
 * the port label above it.
 */
export const LIGHT_CLEARANCE = 18;
/** Room beyond this adds nothing: among such points the one nearest the middle wins. */
const ENOUGH_ROOM = 20;

export function lightSpot(curve: Point[], jacks: Point[]): Point {
  const middle = Math.floor((curve.length - 1) / 2);
  const room = (p: Point) =>
    Math.min(...jacks.map(j => Math.max(Math.abs(p.x - j.x), Math.abs(p.y - j.y))));
  if (room(curve[middle]) >= LIGHT_CLEARANCE) return curve[middle];
  const score = (i: number) => Math.min(room(curve[i]), ENOUGH_ROOM);
  const [best] = [...curve.keys()].sort(
    (a, b) => score(b) - score(a) || Math.abs(a - middle) - Math.abs(b - middle),
  );
  return curve[best];
}
