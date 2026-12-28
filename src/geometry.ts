import type { XYPosition } from '@xyflow/react';
import { CABLE_META, GRID_SIZE, type CableData, type CableType, type CornerStyle, type HandleId } from './types';

export type Size = { width: number; height: number };
export type Rect = { x: number; y: number; width: number; height: number };

// React Flow anchors edges at the outer tip of a handle box. Keep this in sync with .device-handle width in styles.css.
export const HANDLE_SIZE = 10;
export const HANDLE_REACH = HANDLE_SIZE / 2;

export const CORNER_RADIUS = 14;
export const CURVED_RADIUS = 56;
export const BEND_HANDLE_OFFSET = 16;
export const MIN_ADD_HANDLE_SEGMENT = 32;

// Automatic orthogonal routing: cables leave and enter handles straight, then turn in 90° steps.
export const ROUTE_STUB = 20;
export const ROUTE_CLEARANCE = 10;
const TURN_COST = 28;
const CENTER_BIAS = 0.0002;
const BLOCK_COST = 1e6;
const EPS = 1e-6;

export function handlePoint(position: XYPosition, size: Size, handle: HandleId): XYPosition {
  const midX = position.x + size.width / 2;
  const midY = position.y + size.height / 2;
  switch (handle) {
    case 'top':
      return { x: midX, y: position.y - HANDLE_REACH };
    case 'top-right':
      return { x: position.x + size.width + HANDLE_REACH, y: position.y };
    case 'right':
      return { x: position.x + size.width + HANDLE_REACH, y: midY };
    case 'bottom-right':
      return { x: position.x + size.width + HANDLE_REACH, y: position.y + size.height };
    case 'bottom':
      return { x: midX, y: position.y + size.height + HANDLE_REACH };
    case 'bottom-left':
      return { x: position.x - HANDLE_REACH, y: position.y + size.height };
    case 'left':
      return { x: position.x - HANDLE_REACH, y: midY };
    case 'top-left':
      return { x: position.x - HANDLE_REACH, y: position.y };
  }
}

export type CableSegment = {
  index: number;
  start: XYPosition;
  end: XYPosition;
  midpoint: XYPosition;
  addHandle: XYPosition;
  length: number;
};

export type CableGeometry = {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  path: string;
  sourcePort: XYPosition;
  targetPort: XYPosition;
  middle: XYPosition;
  points: XYPosition[];
  segments: CableSegment[];
};

export type CableRouteOptions = {
  sourceSide?: HandleId;
  targetSide?: HandleId;
  sourceBox?: Rect;
  targetBox?: Rect;
  waypoints?: XYPosition[];
  corners?: CornerStyle;
};

function fmt(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function samePoint(a: XYPosition, b: XYPosition): boolean {
  return Math.abs(a.x - b.x) < EPS && Math.abs(a.y - b.y) < EPS;
}

type CardinalSide = 'top' | 'right' | 'bottom' | 'left';

const CORNER_SIDES: Partial<Record<HandleId, [CardinalSide, CardinalSide]>> = {
  'top-right': ['top', 'right'],
  'bottom-right': ['bottom', 'right'],
  'bottom-left': ['bottom', 'left'],
  'top-left': ['top', 'left'],
};

function sideVector(side: CardinalSide): XYPosition {
  switch (side) {
    case 'top':
      return { x: 0, y: -1 };
    case 'right':
      return { x: 1, y: 0 };
    case 'bottom':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
  }
}

// Corner handles have no cardinal direction of their own; pick the adjacent side facing the far end.
function resolveSide(side: HandleId, from: XYPosition, to: XYPosition): CardinalSide {
  const pair = CORNER_SIDES[side];
  if (!pair) return side as CardinalSide;
  const vx = to.x - from.x;
  const vy = to.y - from.y;
  const score = (candidate: CardinalSide) => {
    const vector = sideVector(candidate);
    return vector.x * vx + vector.y * vy;
  };
  return score(pair[0]) >= score(pair[1]) ? pair[0] : pair[1];
}

// Signed grid directions: 0 = east, 1 = south, 2 = west, 3 = north.
const DIR_VECTORS: ReadonlyArray<XYPosition> = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];

function dirOf(vector: XYPosition): number {
  if (vector.x > EPS) return 0;
  if (vector.y > EPS) return 1;
  if (vector.x < -EPS) return 2;
  if (vector.y < -EPS) return 3;
  return -1;
}

function oppositeDir(dir: number): number {
  return (dir + 2) % 4;
}

function sameAxis(a: number, b: number): boolean {
  return a % 2 === b % 2;
}

function uniqueSorted(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const out: number[] = [];
  for (const value of sorted) {
    if (out.length === 0 || value - out[out.length - 1] > EPS) out.push(value);
  }
  return out;
}

function indexOfCoordinate(values: number[], target: number): number {
  let best = 0;
  let bestGap = Infinity;
  for (let i = 0; i < values.length; i += 1) {
    const gap = Math.abs(values[i] - target);
    if (gap < bestGap) {
      best = i;
      bestGap = gap;
    }
  }
  return best;
}

function segmentBlocked(a: XYPosition, b: XYPosition, obstacles: Rect[]): boolean {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  for (const rect of obstacles) {
    const right = rect.x + rect.width;
    const bottom = rect.y + rect.height;
    if (Math.abs(a.y - b.y) < EPS) {
      if (a.y > rect.y + EPS && a.y < bottom - EPS && minX < right - EPS && maxX > rect.x + EPS) return true;
    } else if (Math.abs(a.x - b.x) < EPS) {
      if (a.x > rect.x + EPS && a.x < right - EPS && minY < bottom - EPS && maxY > rect.y + EPS) return true;
    } else {
      return true;
    }
  }
  return false;
}

function pointInside(x: number, y: number, obstacles: Rect[]): boolean {
  for (const rect of obstacles) {
    if (x > rect.x + EPS && x < rect.x + rect.width - EPS && y > rect.y + EPS && y < rect.y + rect.height - EPS) {
      return true;
    }
  }
  return false;
}

type LegResult = { points: XYPosition[]; endDir: number };

// Shortest orthogonal path on a sparse grid (endpoint coordinates, midlines and obstacle edges).
// Obstacles here are only the two endpoint boxes, so cables never double back through their own devices.
function routeLeg(
  start: XYPosition,
  startDir: number | null,
  end: XYPosition,
  endStubDir: number | null,
  obstacles: Rect[],
): LegResult | null {
  const xs = uniqueSorted([start.x, end.x, (start.x + end.x) / 2, ...obstacles.flatMap((o) => [o.x, o.x + o.width])]);
  const ys = uniqueSorted([start.y, end.y, (start.y + end.y) / 2, ...obstacles.flatMap((o) => [o.y, o.y + o.height])]);
  const nx = xs.length;
  const ny = ys.length;
  const pointCount = nx * ny;
  const sxi = indexOfCoordinate(xs, start.x);
  const syi = indexOfCoordinate(ys, start.y);
  const exi = indexOfCoordinate(xs, end.x);
  const eyi = indexOfCoordinate(ys, end.y);
  const startPoint = syi * nx + sxi;
  const endPoint = eyi * nx + exi;
  const stateCount = pointCount * 4;
  const dist = new Float64Array(stateCount).fill(Infinity);
  const prev = new Int32Array(stateCount).fill(-1);
  const done = new Uint8Array(stateCount);
  const cx = (start.x + end.x) / 2;
  const cy = (start.y + end.y) / 2;
  const START_SENTINEL = -2;

  // Tiny lazy binary heap of [cost, state].
  const heapCost: number[] = [];
  const heapState: number[] = [];
  const push = (cost: number, state: number) => {
    let i = heapCost.length;
    heapCost.push(cost);
    heapState.push(state);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heapCost[parent] <= heapCost[i]) break;
      [heapCost[parent], heapCost[i]] = [heapCost[i], heapCost[parent]];
      [heapState[parent], heapState[i]] = [heapState[i], heapState[parent]];
      i = parent;
    }
  };
  const pop = (): [number, number] | null => {
    if (heapCost.length === 0) return null;
    const cost = heapCost[0];
    const state = heapState[0];
    const lastCost = heapCost.pop() as number;
    const lastState = heapState.pop() as number;
    if (heapCost.length > 0) {
      heapCost[0] = lastCost;
      heapState[0] = lastState;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1;
        const right = left + 1;
        let smallest = i;
        if (left < heapCost.length && heapCost[left] < heapCost[smallest]) smallest = left;
        if (right < heapCost.length && heapCost[right] < heapCost[smallest]) smallest = right;
        if (smallest === i) break;
        [heapCost[smallest], heapCost[i]] = [heapCost[i], heapCost[smallest]];
        [heapState[smallest], heapState[i]] = [heapState[i], heapState[smallest]];
        i = smallest;
      }
    }
    return [cost, state];
  };

  const gridPoint = (pointIndex: number): XYPosition => ({
    x: xs[pointIndex % nx],
    y: ys[Math.floor(pointIndex / nx)],
  });
  const canUsePoint = (pointIndex: number): boolean => {
    if (pointIndex === startPoint || pointIndex === endPoint) return true;
    const p = gridPoint(pointIndex);
    return !pointInside(p.x, p.y, obstacles);
  };
  const relax = (state: number, cost: number, from: number) => {
    if (cost < dist[state]) {
      dist[state] = cost;
      prev[state] = from;
      push(cost, state);
    }
  };
  const expand = (state: number, cost: number) => {
    const pointIndex = state >> 2;
    const dir = state & 3;
    const from = gridPoint(pointIndex);
    for (let nd = 0; nd < 4; nd += 1) {
      if (nd === oppositeDir(dir)) continue;
      const xi = (pointIndex % nx) + DIR_VECTORS[nd].x;
      const yi = Math.floor(pointIndex / nx) + DIR_VECTORS[nd].y;
      if (xi < 0 || xi >= nx || yi < 0 || yi >= ny) continue;
      const nextPoint = yi * nx + xi;
      if (!canUsePoint(nextPoint)) continue;
      const to = gridPoint(nextPoint);
      if (segmentBlocked(from, to, obstacles)) continue;
      const length = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
      if (length < EPS) continue;
      const bias = nd % 2 === 0 ? length * CENTER_BIAS * Math.abs(from.y - cy) : length * CENTER_BIAS * Math.abs(from.x - cx);
      const turn = nd === dir ? 0 : TURN_COST;
      relax(nextPoint * 4 + nd, cost + length + turn + bias, state);
    }
  };

  if (startDir !== null) {
    const startState = startPoint * 4 + startDir;
    dist[startState] = 0;
    push(0, startState);
  } else {
    const from = gridPoint(startPoint);
    for (let nd = 0; nd < 4; nd += 1) {
      const xi = (startPoint % nx) + DIR_VECTORS[nd].x;
      const yi = Math.floor(startPoint / nx) + DIR_VECTORS[nd].y;
      if (xi < 0 || xi >= nx || yi < 0 || yi >= ny) continue;
      const nextPoint = yi * nx + xi;
      if (!canUsePoint(nextPoint)) continue;
      const to = gridPoint(nextPoint);
      if (segmentBlocked(from, to, obstacles)) continue;
      const length = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
      if (length < EPS) continue;
      const bias = nd % 2 === 0 ? length * CENTER_BIAS * Math.abs(from.y - cy) : length * CENTER_BIAS * Math.abs(from.x - cx);
      relax(nextPoint * 4 + nd, length + bias, START_SENTINEL);
    }
  }

  for (;;) {
    const top = pop();
    if (!top) break;
    const [cost, state] = top;
    if (done[state] || cost > dist[state]) continue;
    done[state] = 1;
    expand(state, cost);
  }

  let bestState = -1;
  let bestCost = Infinity;
  for (let dir = 0; dir < 4; dir += 1) {
    const state = endPoint * 4 + dir;
    if (!Number.isFinite(dist[state])) continue;
    let cost = dist[state];
    if (endStubDir !== null) {
      if (dir === oppositeDir(endStubDir)) cost += BLOCK_COST;
      else if (!sameAxis(dir, endStubDir)) cost += TURN_COST;
    }
    if (cost < bestCost) {
      bestCost = cost;
      bestState = state;
    }
  }
  if (bestState < 0 || bestCost >= BLOCK_COST) return null;

  const reversed: XYPosition[] = [];
  let cursor = bestState;
  for (;;) {
    reversed.push(gridPoint(cursor >> 2));
    const from = prev[cursor];
    if (from === START_SENTINEL) {
      reversed.push(start);
      break;
    }
    if (from < 0) break;
    cursor = from;
  }
  const points = reversed.reverse();
  if (points.length < 2) return null;
  const last = points[points.length - 1];
  const beforeLast = points[points.length - 2];
  const endDir = dirOf({ x: last.x - beforeLast.x, y: last.y - beforeLast.y });
  return { points, endDir: endDir >= 0 ? endDir : bestState & 3 };
}

function simplifyOrthogonal(points: XYPosition[]): XYPosition[] {
  const out: XYPosition[] = [];
  for (const point of points) {
    if (out.length === 0 || !samePoint(out[out.length - 1], point)) out.push({ x: point.x, y: point.y });
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 1; i < out.length - 1; i += 1) {
      const a = out[i - 1];
      const b = out[i];
      const c = out[i + 1];
      const sameX = Math.abs(a.x - b.x) < EPS && Math.abs(b.x - c.x) < EPS;
      const sameY = Math.abs(a.y - b.y) < EPS && Math.abs(b.y - c.y) < EPS;
      if (!sameX && !sameY) continue;
      // Only merge straight-through points; never hide a 180° reversal.
      if ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) >= 0) {
        out.splice(i, 1);
        changed = true;
        i -= 1;
      }
    }
  }
  if (out.length === 1) out.push({ ...out[0] });
  return out;
}

function defaultSide(from: XYPosition, to: XYPosition, source: boolean): HandleId {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    if (source) return dx >= 0 ? 'right' : 'left';
    return dx >= 0 ? 'left' : 'right';
  }
  if (source) return dy >= 0 ? 'bottom' : 'top';
  return dy >= 0 ? 'top' : 'bottom';
}

function stubLength(source: XYPosition, sourceSide: CardinalSide, target: XYPosition, targetSide: CardinalSide): number {
  const facing: Record<CardinalSide, CardinalSide> = { top: 'bottom', right: 'left', bottom: 'top', left: 'right' };
  if (facing[sourceSide] === targetSide) {
    const horizontal = sourceSide === 'left' || sourceSide === 'right';
    const pointsAtEachOther = horizontal
      ? sourceSide === 'right'
        ? target.x > source.x
        : target.x < source.x
      : sourceSide === 'bottom'
        ? target.y > source.y
        : target.y < source.y;
    if (pointsAtEachOther) {
      const gap = horizontal ? Math.abs(target.x - source.x) : Math.abs(target.y - source.y);
      return Math.min(ROUTE_STUB, Math.max(ROUTE_CLEARANCE + 4, (gap - 8) / 2));
    }
  }
  return ROUTE_STUB;
}

function inflate(rect: Rect, amount: number): Rect {
  return { x: rect.x - amount, y: rect.y - amount, width: rect.width + amount * 2, height: rect.height + amount * 2 };
}

export function routeOrthogonal(
  source: XYPosition,
  sourceSide: HandleId,
  target: XYPosition,
  targetSide: HandleId,
  waypoints: XYPosition[] = [],
  sourceBox?: Rect,
  targetBox?: Rect,
): XYPosition[] {
  const sourceCard = resolveSide(sourceSide, source, target);
  const targetCard = resolveSide(targetSide, target, source);
  const out = sideVector(sourceCard);
  const into = sideVector(targetCard);
  const stub = stubLength(source, sourceCard, target, targetCard);
  const sourceStub = { x: source.x + out.x * stub, y: source.y + out.y * stub };
  const targetStub = { x: target.x + into.x * stub, y: target.y + into.y * stub };
  const obstacles: Rect[] = [];
  if (sourceBox) obstacles.push(inflate(sourceBox, ROUTE_CLEARANCE));
  if (targetBox) obstacles.push(inflate(targetBox, ROUTE_CLEARANCE));
  const targetStubDir = dirOf({ x: target.x - targetStub.x, y: target.y - targetStub.y });

  const points: XYPosition[] = [source, sourceStub];
  let cursor = sourceStub;
  let cursorDir: number | null = dirOf(out);
  const stops = [...waypoints.map((point) => ({ x: point.x, y: point.y })), targetStub];

  for (let i = 0; i < stops.length; i += 1) {
    const next = stops[i];
    const isFinal = i === stops.length - 1;
    if (samePoint(cursor, next)) continue;
    const leg = routeLeg(cursor, cursorDir, next, isFinal ? targetStubDir : null, obstacles);
    if (leg) {
      for (let j = 1; j < leg.points.length; j += 1) points.push(leg.points[j]);
      cursorDir = leg.endDir;
    } else {
      // Fallback when both boxes leave no clear channel: a simple elbow through the stop.
      const elbow =
        cursorDir !== null && cursorDir % 2 === 0 ? { x: next.x, y: cursor.y } : { x: cursor.x, y: next.y };
      points.push(elbow, next);
      const dir = dirOf({ x: next.x - elbow.x, y: next.y - elbow.y });
      if (dir >= 0) cursorDir = dir;
    }
    cursor = next;
  }
  points.push(target);
  return simplifyOrthogonal(points);
}

function distanceAlongPolyline(points: XYPosition[], target: XYPosition): number {
  let best = Infinity;
  let bestAlong = 0;
  let walked = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < EPS) continue;
    const t = Math.max(0, Math.min(1, ((target.x - a.x) * dx + (target.y - a.y) * dy) / (len * len)));
    const distance = Math.hypot(target.x - (a.x + dx * t), target.y - (a.y + dy * t));
    if (distance < best) {
      best = distance;
      bestAlong = walked + len * t;
    }
    walked += len;
  }
  return bestAlong;
}

// Index in waypoints where a new stop picked on segmentIndex belongs, keeping the path order.
export function waypointInsertIndex(points: XYPosition[], waypoints: XYPosition[], segmentIndex: number): number {
  const start = points[segmentIndex];
  const end = points[segmentIndex + 1];
  if (!start || !end) return waypoints.length;
  const along = distanceAlongPolyline(points, { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 });
  return waypoints.filter((waypoint) => distanceAlongPolyline(points, waypoint) <= along + 0.01).length;
}

function polylinePath(points: XYPosition[], corners: CornerStyle): string {
  if (points.length === 2) {
    return `M ${fmt(points[0].x)} ${fmt(points[0].y)} L ${fmt(points[1].x)} ${fmt(points[1].y)}`;
  }
  let d = `M ${fmt(points[0].x)} ${fmt(points[0].y)}`;
  const maxRadius = corners === 'sharp' ? 0 : corners === 'curved' ? CURVED_RADIUS : CORNER_RADIUS;
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1];
    const corner = points[i];
    const next = points[i + 1];
    const v1x = corner.x - prev.x;
    const v1y = corner.y - prev.y;
    const v2x = next.x - corner.x;
    const v2y = next.y - corner.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    const radius = Math.min(maxRadius, len1 / 2, len2 / 2);
    if (radius < 0.01) {
      d += ` L ${fmt(corner.x)} ${fmt(corner.y)}`;
      continue;
    }
    const beforeX = corner.x - (v1x / len1) * radius;
    const beforeY = corner.y - (v1y / len1) * radius;
    const afterX = corner.x + (v2x / len2) * radius;
    const afterY = corner.y + (v2y / len2) * radius;
    d += ` L ${fmt(beforeX)} ${fmt(beforeY)} Q ${fmt(corner.x)} ${fmt(corner.y)} ${fmt(afterX)} ${fmt(afterY)}`;
  }
  const last = points[points.length - 1];
  return `${d} L ${fmt(last.x)} ${fmt(last.y)}`;
}

export function nearestPointOnPolyline(points: XYPosition[], target: XYPosition): XYPosition {
  if (points.length === 0) return { ...target };
  if (points.length === 1) return { ...points[0] };
  let best = { ...points[0] };
  let bestDistance = Infinity;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy;
    const t = lengthSq > 0 ? Math.max(0, Math.min(1, ((target.x - a.x) * dx + (target.y - a.y) * dy) / lengthSq)) : 0;
    const point = { x: a.x + dx * t, y: a.y + dy * t };
    const distance = (target.x - point.x) ** 2 + (target.y - point.y) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = point;
    }
  }
  return best;
}

function pointAtFraction(points: XYPosition[], fraction: number): XYPosition {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  if (total === 0) return { ...points[0] };
  const target = total * fraction;
  let walked = 0;
  for (let i = 1; i < points.length; i += 1) {
    const start = points[i - 1];
    const end = points[i];
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    if (walked + length >= target && length > 0) {
      const t = (target - walked) / length;
      return { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t };
    }
    walked += length;
  }
  return { ...points[points.length - 1] };
}

function cableSegments(points: XYPosition[]): CableSegment[] {
  const segments: CableSegment[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const start = points[i];
    const end = points[i + 1];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    const midpoint = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
    const offset = BEND_HANDLE_OFFSET;
    const addHandle =
      length > 0
        ? { x: midpoint.x - (dy / length) * offset, y: midpoint.y + (dx / length) * offset }
        : { ...midpoint };
    segments.push({ index: i, start, end, midpoint, addHandle, length });
  }
  return segments;
}

export function buildCableGeometry(
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number,
  options: CableRouteOptions = {},
): CableGeometry {
  const source = { x: sourceX, y: sourceY };
  const target = { x: targetX, y: targetY };
  const sourceSide = options.sourceSide ?? defaultSide(source, target, true);
  const targetSide = options.targetSide ?? defaultSide(source, target, false);
  const points = routeOrthogonal(
    source,
    sourceSide,
    target,
    targetSide,
    options.waypoints ?? [],
    options.sourceBox,
    options.targetBox,
  );
  return {
    sourceX,
    sourceY,
    targetX,
    targetY,
    path: polylinePath(points, options.corners ?? 'rounded'),
    sourcePort: pointAtFraction(points, 0.16),
    targetPort: pointAtFraction(points, 0.84),
    middle: pointAtFraction(points, 0.5),
    points,
    segments: cableSegments(points),
  };
}

function roundPoint(point: XYPosition): XYPosition {
  return { x: Math.round(point.x), y: Math.round(point.y) };
}

// Adds a bend when straight, otherwise rotates the whole bend shape 90° clockwise around the cable's chord midpoint.
export function turnCableWaypoints(
  source: XYPosition,
  target: XYPosition,
  waypoints: XYPosition[],
): XYPosition[] {
  const cx = (source.x + target.x) / 2;
  const cy = (source.y + target.y) / 2;
  if (waypoints.length === 0) {
    const dx = target.x - source.x;
    const dy = target.y - source.y;
    const length = Math.hypot(dx, dy);
    const ux = length > 0 ? dx / length : 1;
    const uy = length > 0 ? dy / length : 0;
    const steps = Math.round((Math.max(64, Math.min(160, length * 0.35))) / GRID_SIZE);
    const offset = Math.max(64, Math.min(160, steps * GRID_SIZE));
    return [roundPoint({ x: cx - uy * offset, y: cy + ux * offset })];
  }
  return waypoints.map((point) => roundPoint({ x: cx - (point.y - cy), y: cy + (point.x - cx) }));
}

export function cableStroke(cableType: CableType): {
  stroke: string;
  strokeWidth: number;
  strokeDasharray?: string;
  strokeLinecap: 'round';
} {
  const meta = CABLE_META[cableType];
  return {
    stroke: meta.color,
    strokeWidth: meta.width,
    strokeDasharray: meta.dash,
    strokeLinecap: 'round',
  };
}

export function cableStrokeFromData(data: CableData) {
  return cableStroke(data.cableType);
}
