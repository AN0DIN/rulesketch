// Right-angle arrow routing, computed here (not by the display library) so that three rules
// can be guaranteed and tested:
// 1. two arrows going to DIFFERENT targets never share a segment
//    (distinct start points, spaced parallel trunks); towards the SAME target, they may merge;
// 2. an arrow crosses no block; a back arrow (loop) goes around the side;
// 3. each label sits on a segment that belongs to its own arrow, preferably near the target,
//    without covering a block, another arrow or another label.
// Method: grid of possible lines (block edges + spaced lanes in the gaps),
// cheapest path search (length, bends, crossings), arrow by arrow.
// Pure module (no React, no browser): used by the interface and by the tests.
import type { Box, Side } from "./types.ts";

export type Shape = "rect" | "diamond" | "pointed" | "chevron"; // pointed: points on the left and right (hexagon, pill); chevron: notch on the left
export const NEXT_POINT = 13;
export type ShapedBox = Box & { shape: Shape };
export type Point = [number, number];
export interface Connection {
  id: string;
  from: string;
  to: string;
  label?: { w: number; h: number };
  prefer?: { source: Side; target: Side };
  back?: boolean; // routed after the others
}
export interface Path { points: Point[]; label?: { x: number; y: number; w: number; h: number } }
export interface Segment { a: Point; b: Point }

type Dir = 0 | 1 | 2 | 3; // right, down, left, up
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
const MARGIN = 10; // minimum distance between an arrow and a block it runs along
const STEP = 14; // spacing of parallel lanes
const BEND = 36, CROSSING = 700, BEND_ON_OTHER = 400, OTHER_SIDE = 160;
const STAIR = 30; // shorter stretch between two bends: a "stair", penalized by one more bend

interface Port { x: number; y: number; dir: Dir; side: Side; offset: number }

function ports(b: ShapedBox & { cx?: number; cy?: number }): Port[] {
  // centre taken before rounding: two blocks centred on the same line have exactly the same one
  const cx = b.cx ?? Math.round(b.x + b.w / 2), cy = b.cy ?? Math.round(b.y + b.h / 2);
  const out: Port[] = [];
  const spread = (side: Side, dir: Dir, fixed: number, from: number, to: number, centre: number, step: number) => {
    for (let k = -4; k <= 4; k++) {
      const v = centre + k * step;
      if (v >= from && v <= to) out.push(dir % 2 === 0 ? { x: fixed, y: v, dir, side, offset: Math.abs(k) } : { x: v, y: fixed, dir, side, offset: Math.abs(k) });
    }
  };
  if (b.shape === "diamond") {
    out.push({ x: b.x + b.w, y: cy, dir: 0, side: "right", offset: 0 }, { x: cx, y: b.y + b.h, dir: 1, side: "bottom", offset: 0 });
    out.push({ x: b.x, y: cy, dir: 2, side: "left", offset: 0 }, { x: cx, y: b.y, dir: 3, side: "top", offset: 0 });
    // middles of the slanted sides: useful for back arrows
    const qx = Math.round(b.x + (3 * b.w) / 4), qy = Math.round(b.y + (3 * b.h) / 4);
    out.push({ x: qx, y: qy, dir: 1, side: "br", offset: 0 }, { x: qx, y: qy, dir: 0, side: "br", offset: 0 });
    return out.map((p) => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) }));
  }
  const edgeV = b.shape === "pointed" || b.shape === "chevron" ? Math.min(b.w * 0.2, 40) : 12;
  spread("top", 3, b.y, b.x + edgeV, b.x + b.w - edgeV, cx, STEP);
  spread("bottom", 1, b.y + b.h, b.x + edgeV, b.x + b.w - edgeV, cx, STEP);
  if (b.shape === "pointed" || b.shape === "chevron") {
    out.push({ x: b.x + b.w, y: cy, dir: 0, side: "right", offset: 0 }, { x: b.shape === "chevron" ? b.x + NEXT_POINT : b.x, y: cy, dir: 2, side: "left", offset: 0 });
  } else {
    spread("right", 0, b.x + b.w, b.y + 10, b.y + b.h - 10, cy, 12);
    spread("left", 2, b.x, b.y + 10, b.y + b.h - 10, cy, 12);
  }
  return out.map((p) => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) }));
}

/** Point where the short arrow stub from the port leaves the block's margin zone. */
function exitPoint(b: Box, p: Port): Point {
  if (p.dir === 0) return [Math.round(b.x + b.w + MARGIN), p.y];
  if (p.dir === 2) return [Math.round(b.x - MARGIN), p.y];
  if (p.dir === 1) return [p.x, Math.round(b.y + b.h + MARGIN)];
  return [p.x, Math.round(b.y - MARGIN)];
}

/** Longer arrow stub in front of the target, to hold the label (length depends on the arrival direction). */
function longExit(b: Box, p: Port, e: { w: number; h: number }): Point {
  const L = (p.dir % 2 === 0 ? e.w : e.h) + 2 * 8 + MARGIN;
  if (p.dir === 0) return [Math.round(b.x + b.w + L), p.y];
  if (p.dir === 2) return [Math.round(b.x - L), p.y];
  if (p.dir === 1) return [p.x, Math.round(b.y + b.h + L)];
  return [p.x, Math.round(b.y - L)];
}

/** Possible lines on one axis: ports, block edges (with margin), spaced lanes in the free gaps. */
function lines(fixed: number[], spans: [number, number][]): number[] {
  const v = new Set(fixed.map(Math.round));
  const sorted = spans.map(([a, b]) => [a - MARGIN, b + MARGIN] as [number, number]).sort((p, q) => p[0] - q[0]);
  const merged: [number, number][] = [];
  for (const s of sorted) {
    const d = merged.at(-1);
    if (d && s[0] <= d[1]) d[1] = Math.max(d[1], s[1]);
    else merged.push([...s]);
  }
  for (const [a, b] of merged) v.add(Math.round(a)).add(Math.round(b));
  for (let i = 0; i + 1 < merged.length; i++) {
    const a = merged[i][1], b = merged[i + 1][0], n = Math.floor((b - a) / STEP) - 1;
    for (let k = 1; k <= Math.min(n, 9); k++) v.add(Math.round((a + b) / 2 + (k % 2 ? 1 : -1) * Math.floor(k / 2) * STEP));
  }
  // outer lanes, to go around the whole drawing
  const min = merged[0]?.[0] ?? 0, max = merged.at(-1)?.[1] ?? 0;
  for (let k = 1; k <= 6; k++) v.add(Math.round(min - k * STEP)).add(Math.round(max + k * STEP));
  return [...v].sort((a, b) => a - b);
}

class Heap<T> {
  private t: [number, T][] = [];
  get size() { return this.t.length; }
  push(p: number, v: T) {
    const t = this.t; t.push([p, v]);
    let i = t.length - 1;
    while (i > 0) { const j = (i - 1) >> 1; if (t[j][0] <= t[i][0]) break; [t[i], t[j]] = [t[j], t[i]]; i = j; }
  }
  pop(): [number, T] {
    const t = this.t, top = t[0], last = t.pop()!;
    if (t.length) {
      t[0] = last; let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < t.length && t[l][0] < t[m][0]) m = l;
        if (r < t.length && t[r][0] < t[m][0]) m = r;
        if (m === i) break; [t[i], t[m]] = [t[m], t[i]]; i = m;
      }
    }
    return top;
  }
}

export function routeArrows(rawBoxes: Record<string, ShapedBox>, connections: Connection[], reserved: Segment[] = []): Record<string, Path> {
  // integer coordinates: otherwise half a pixel puts an exit point back inside a block's margin
  const boxes = Object.fromEntries(Object.entries(rawBoxes).map(([id, b]) => {
    const x = Math.round(b.x), y = Math.round(b.y);
    return [id, { ...b, x, y, w: Math.round(b.x + b.w) - x, h: Math.round(b.y + b.h) - y, cx: Math.round(b.x + b.w / 2), cy: Math.round(b.y + b.h / 2) }];
  }));
  const list = Object.values(boxes);
  const portsOf = new Map(Object.entries(boxes).map(([id, b]) => [id, ports(b)]));
  const fx: number[] = [], fy: number[] = [];
  for (const [id, ps] of portsOf) for (const p of ps) { const [sx, sy] = exitPoint(boxes[id], p); fx.push(p.x, sx); fy.push(p.y, sy); }
  for (const r of reserved) fx.push(r.a[0], r.b[0]), fy.push(r.a[1], r.b[1]);
  for (const l of connections) if (l.label && boxes[l.to]) for (const p of portsOf.get(l.to)!) { const [sx, sy] = longExit(boxes[l.to], p, l.label); fx.push(sx); fy.push(sy); }
  const xs = lines(fx, list.map((b) => [b.x, b.x + b.w])), ys = lines(fy, list.map((b) => [b.y, b.y + b.h]));
  const nx = xs.length, ny = ys.length, ix = new Map(xs.map((v, i) => [v, i])), iy = new Map(ys.map((v, i) => [v, i]));

  // Forbidden points: inside a block or its margin.
  const inside = (x: number, y: number) => list.some((b) => x > b.x - MARGIN && x < b.x + b.w + MARGIN && y > b.y - MARGIN && y < b.y + b.h + MARGIN);
  const free = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) free[j * nx + i] = inside(xs[i], ys[j]) ? 0 : 1;
  // A step between two free neighbouring points can still graze a block: test its middle (computed once).
  const hFree = new Uint8Array(nx * ny), vFree = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (i + 1 < nx && free[k] && free[k + 1] && !inside((xs[i] + xs[i + 1]) / 2, ys[j])) hFree[k] = 1;
      if (j + 1 < ny && free[k] && free[k + nx] && !inside(xs[i], (ys[j] + ys[j + 1]) / 2)) vFree[k] = 1;
    }
  const stepFree = (i: number, j: number, d: Dir) => {
    const i2 = i + DX[d], j2 = j + DY[d];
    if (i2 < 0 || j2 < 0 || i2 >= nx || j2 >= ny) return false;
    return d === 0 ? !!hFree[j * nx + i] : d === 2 ? !!hFree[j * nx + i2] : d === 1 ? !!vFree[j * nx + i] : !!vFree[j2 * nx + i];
  };

  // Occupation: per elementary step (h/v), the target of the arrow using it; per point, the arrows passing through.
  const stepTaken = new Map<string, string>();
  const pointTaken = new Map<number, Set<string>>();
  const bendKeys = new Set<number>(); // points where an arrow turns: no other may pass there
  const stepKey = (i: number, j: number, d: Dir) => (d === 0 ? `h${i},${j}` : d === 2 ? `h${i - 1},${j}` : d === 1 ? `v${i},${j}` : `v${i},${j - 1}`);
  const portTaken = new Map<string, string>(); // "x,y" -> target
  // Reserved links (definition dotted lines): nobody uses them.
  for (const r of reserved) {
    const [x0, x1] = [Math.min(r.a[0], r.b[0]), Math.max(r.a[0], r.b[0])], [y0, y1] = [Math.min(r.a[1], r.b[1]), Math.max(r.a[1], r.b[1])];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      if (y0 === y1 && ys[j] === y0 && xs[i] >= x0 && xs[i] < x1) stepTaken.set(`h${i},${j}`, "#reserved");
      if (x0 === x1 && xs[i] === x0 && ys[j] >= y0 && ys[j] < y1) stepTaken.set(`v${i},${j}`, "#reserved");
      // crossing a dotted line costs like crossing an arrow: it reads the same way
      if ((y0 === y1 && ys[j] === y0 && xs[i] > x0 && xs[i] < x1) || (x0 === x1 && xs[i] === x0 && ys[j] > y0 && ys[j] < y1)) pointTaken.set(j * nx + i, new Set(["#reserved"]));
    }
    portTaken.set(`${r.a[0]},${r.a[1]}`, "#reserved").set(`${r.b[0]},${r.b[1]}`, "#reserved");
  }

  const blocked = new Uint8Array(nx * ny); // points reserved for labels: no arrow passes there
  const paths: Record<string, Path> = {};
  // Routing order: first the arrows that go straight down (the skeleton), then labelled answers
  // (they take the natural exits of the block and the stub near the target for their label), then the rest;
  // back arrows last. At equal rank, file order.
  const rankClass = (l: Connection) => (l.back ? 3 : 0) + (l.prefer?.source === "bottom" && l.prefer.target === "top" ? 0 : l.label ? 1 : 2);
  // Within a rank, short arrows first: a long arrow (a shortcut that skips several blocks) comes after
  // the short exits it would otherwise cut, so it pays for the crossings and goes around them.
  const span = (l: Connection) => {
    const a = boxes[l.from], b = boxes[l.to];
    return a && b ? Math.abs(a.cx - b.cx) + Math.abs(a.cy - b.cy) : 0;
  };
  const order = connections.map((l, n) => ({ l, n, r: rankClass(l), s: span(l) }))
    .sort((a, b) => a.r - b.r || a.s - b.s || a.n - b.n).map((x) => x.l);
  for (const l of order) {
    const bs = boxes[l.from], bc = boxes[l.to];
    if (!bs || !bc) continue;
    const cost = (p: Port, pref?: Side) => (pref && p.side === pref ? 0 : pref === "br" && p.side === "right" ? OTHER_SIDE / 2 : OTHER_SIDE) + p.offset * 6;
    const starts = portsOf.get(l.from)!.filter((p) => { const u = portTaken.get(`${p.x},${p.y}`); return u === undefined || u === l.to; });
    const arrivals = portsOf.get(l.to)!.filter((p) => { const u = portTaken.get(`${p.x},${p.y}`); return u === undefined || u === l.to; });
    const goals = new Map<number, { p: Port; extra: number; long: boolean }[]>();
    const addGoal = (k: number, b: { p: Port; extra: number; long: boolean }) => { if (!goals.has(k)) goals.set(k, []); goals.get(k)!.push(b); };
    for (const p of arrivals) {
      const [sx, sy] = exitPoint(bc, p), i = ix.get(sx), j = iy.get(sy);
      if (i === undefined || j === undefined || !free[j * nx + i] || blocked[j * nx + i]) continue;
      // With a label: aim first at the long stub (room for the label near the target), clear of any passage.
      let long = false;
      if (l.label) {
        const [lx, ly] = longExit(bc, p, l.label), li = ix.get(lx), lj = iy.get(ly);
        if (li !== undefined && lj !== undefined) {
          const d = ((p.dir + 2) % 4) as Dir; // walking direction towards the target
          let ok = true;
          for (let a = li, b = lj; ok && (a !== i || b !== j); a += DX[d], b += DY[d]) {
            const k = b * nx + a;
            if (a < 0 || b < 0 || a >= nx || b >= ny || !free[k] || blocked[k] || pointTaken.has(k) || !stepFree(a, b, d) || stepTaken.has(stepKey(a, b, d))) ok = false;
          }
          if (ok) { addGoal(lj * nx + li, { p, extra: cost(p, l.prefer?.target), long: true }); long = true; }
        }
      }
      addGoal(j * nx + i, { p, extra: cost(p, l.prefer?.target) + (l.label ? 40 : 0), long: false });
    }
    const goalsXY = [...goals.keys()].map((k) => [xs[k % nx], ys[Math.floor(k / nx)]]);
    const h = (i: number, j: number) => Math.min(...goalsXY.map(([x, y]) => Math.abs(x - xs[i]) + Math.abs(y - ys[j])));

    // A*: state = (point, arrival direction)
    const N = nx * ny * 4, g = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), startPort = new Map<number, Port>();
    const heap = new Heap<number>();
    for (const p of starts) {
      const [sx, sy] = exitPoint(bs, p), i = ix.get(sx), j = iy.get(sy);
      if (i === undefined || j === undefined || !free[j * nx + i]) continue;
      const e = (j * nx + i) * 4 + p.dir, c = cost(p, l.prefer?.source) + Math.abs(sx - p.x) + Math.abs(sy - p.y);
      if (c < g[e]) { g[e] = c; startPort.set(e, p); heap.push(c + h(i, j), e); }
    }
    // Length of the straight stretch ending at state e, if it starts with a bend (otherwise: start, no stair).
    const stretch = (e: number) => {
      const d = e % 4, k = e >> 2;
      let p = e;
      while (prev[p] >= 0 && prev[p] % 4 === d) p = prev[p];
      if (prev[p] < 0) return Infinity;
      const k0 = prev[p] >> 2;
      return Math.abs(xs[k % nx] - xs[k0 % nx]) + Math.abs(ys[Math.floor(k / nx)] - ys[Math.floor(k0 / nx)]);
    };
    let end = -1, endPort: Port | undefined, endLong = false, best = Infinity;
    while (heap.size) {
      const [f, e] = heap.pop();
      if (f >= best) break;
      const d = (e % 4) as Dir, k = (e - d) / 4, i = k % nx, j = (k - i) / nx;
      if (f - h(i, j) > g[e] + 1e-6) continue;
      for (const b of goals.get(k) ?? []) {
        const entry = ((b.p.dir + 2) % 4) as Dir;
        const c = g[e] + b.extra + (d === entry ? 0 : BEND + (stretch(e) < STAIR ? BEND : 0)) + Math.abs(xs[i] - b.p.x) + Math.abs(ys[j] - b.p.y);
        if (d !== ((entry + 2) % 4) && c < best) { best = c; end = e; endPort = b.p; endLong = b.long; }
      }
      for (const nd of [0, 1, 2, 3] as Dir[]) {
        if (nd === (d + 2) % 4 || !stepFree(i, j, nd)) continue;
        const occ = stepTaken.get(stepKey(i, j, nd));
        if (occ !== undefined && occ !== l.to) continue; // rule 1: never on the segment of an arrow to another target
        if (occ !== undefined && l.label) continue; // a labelled answer keeps its own path up to the target
        const i2 = i + DX[nd], j2 = j + DY[nd], k2 = j2 * nx + i2;
        if (blocked[k2]) continue;
        let c = Math.abs(xs[i2] - xs[i]) + Math.abs(ys[j2] - ys[j]);
        if (occ === l.to) c *= 0.4; // joining an arrow to the same target: encouraged
        if (nd !== d) {
          c += BEND;
          if (stretch(e) < STAIR) c += BEND;
          if (pointTaken.get(k)?.size && ![...pointTaken.get(k)!].every((x) => x === l.to)) c += BEND_ON_OTHER;
        }
        const others = pointTaken.get(k2);
        if (others && ![...others].every((x) => x === l.to)) c += bendKeys.has(k2) ? BEND_ON_OTHER : CROSSING;
        const e2 = k2 * 4 + nd, ng = g[e] + c;
        if (ng < g[e2]) { g[e2] = ng; prev[e2] = e; heap.push(ng + h(i2, j2), e2); }
      }
    }
    if (end < 0 || !endPort) continue; // no path: the arrow is not drawn (the test reports it)

    // Rebuild, then reserve the steps and points used.
    const states: number[] = [];
    for (let e = end; e >= 0; e = prev[e]) states.unshift(e);
    const p0 = startPort.get(states[0])!;
    const pts: Point[] = [[p0.x, p0.y]];
    let dPrev = -1;
    for (let n = 0; n < states.length; n++) {
      const e = states[n], d = e % 4, k = (e - d) / 4, i = k % nx, j = (k - i) / nx;
      if (n > 0) stepTaken.set(stepKey(i - DX[d], j - DY[d], d as Dir), l.to);
      if (!pointTaken.has(k)) pointTaken.set(k, new Set());
      pointTaken.get(k)!.add(l.to);
      if (n > 0 && d !== dPrev) bendKeys.add(states[n - 1] >> 2);
      dPrev = d;
      pts.push([xs[i], ys[j]]);
    }
    if (l.label && !endLong) {
      // no long stub: the last straight stretch carries the label; no other arrow joins it
      const dEnd = states.at(-1)! % 4;
      for (let n = states.length - 1; n > 0 && states[n] % 4 === dEnd; n--) {
        const e = states[n], k = (e - dEnd) / 4, i = k % nx, j = (k - i) / nx;
        stepTaken.set(stepKey(i - DX[dEnd], j - DY[dEnd], dEnd as Dir), `#label ${l.id}`);
        if (n < states.length - 1) blocked[k] = 1;
      }
    }
    if (endLong) {
      // the long stub: reserved (no passage, no crossing) for the label
      const d = ((endPort.dir + 2) % 4) as Dir, kf = end >> 2;
      const [sx, sy] = exitPoint(bc, endPort), ki = iy.get(sy)! * nx + ix.get(sx)!;
      for (let k = kf; ; ) {
        blocked[k] = 1;
        if (k === ki) break;
        const i = k % nx, j = (k - i) / nx;
        stepTaken.set(stepKey(i, j, d), l.to);
        k = (j + DY[d]) * nx + i + DX[d];
      }
      pts.push([sx, sy]);
    }
    pts.push([endPort.x, endPort.y]);
    portTaken.set(`${p0.x},${p0.y}`, l.to).set(`${endPort.x},${endPort.y}`, l.to);
    paths[l.id] = { points: simplify(pts) };
  }
  placeLabels(boxes, connections, paths, reserved);
  return paths;
}

/** Removes aligned points (keeps only the bends). */
export function simplify(pts: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of pts) {
    if (out.length && out.at(-1)![0] === p[0] && out.at(-1)![1] === p[1]) continue;
    if (out.length >= 2) {
      const a = out.at(-2)!, b = out.at(-1)!;
      if ((a[0] === b[0] && b[0] === p[0]) || (a[1] === b[1] && b[1] === p[1])) out.pop();
    }
    out.push(p);
  }
  return out;
}

export const segments = (pts: Point[]): Segment[] => pts.slice(1).map((b, i) => ({ a: pts[i], b }));
type Rect = { x: number; y: number; w: number; h: number };
/** Does a segment touch the inside of a rectangle? */
export function segmentInRect(s: Segment, r: Rect, inset = 0): boolean {
  const x0 = Math.min(s.a[0], s.b[0]), x1 = Math.max(s.a[0], s.b[0]), y0 = Math.min(s.a[1], s.b[1]), y1 = Math.max(s.a[1], s.b[1]);
  return x1 > r.x + inset && x0 < r.x + r.w - inset && y1 > r.y + inset && y0 < r.y + r.h - inset;
}
export const rectsTouch = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function placeLabels(boxes: Record<string, Box>, connections: Connection[], paths: Record<string, Path>, reserved: Segment[]) {
  const placed: Rect[] = [];
  for (const l of connections) {
    const t = paths[l.id];
    if (!t || !l.label) continue;
    const { w, h } = l.label;
    const others = connections.filter((x) => x.id !== l.id && paths[x.id]).flatMap((x) => segments(paths[x.id].points)).concat(reserved);
    const segs = segments(t.points);
    let choice: Rect | undefined;
    // from the last segment (near the target) to the first; horizontal ones first
    for (const horizontalOnly of [true, false]) {
      for (let n = segs.length - 1; n >= 0 && !choice; n--) {
        const s = segs[n], horiz = s.a[1] === s.b[1];
        if (horizontalOnly && !horiz) continue;
        const len = Math.abs(s.b[0] - s.a[0]) + Math.abs(s.b[1] - s.a[1]), need = (horiz ? w : h) + 8;
        if (len < need) continue;
        const step = Math.max(4, Math.floor((len - need) / 12));
        for (let u = len - need / 2 - 4; u >= need / 2 + 4 - 1e-6; u -= step) {
          // u: distance from the start of the segment; start from the target end
          const f = u / len, cx = s.a[0] + (s.b[0] - s.a[0]) * f, cy = s.a[1] + (s.b[1] - s.a[1]) * f;
          const r = { x: cx - w / 2, y: cy - h / 2, w, h };
          if (Object.values(boxes).some((b) => rectsTouch(r, { x: b.x - 2, y: b.y - 2, w: b.w + 4, h: b.h + 4 }))) continue;
          if (others.some((a) => segmentInRect(a, r))) continue;
          if (placed.some((p) => rectsTouch(r, p))) continue;
          choice = r;
          break;
        }
      }
      if (choice) break;
    }
    if (!choice) {
      // fallback: middle of the longest segment (the test will report the overlap)
      const s = [...segs].sort((p, q) => Math.abs(q.b[0] - q.a[0]) + Math.abs(q.b[1] - q.a[1]) - Math.abs(p.b[0] - p.a[0]) - Math.abs(p.b[1] - p.a[1]))[0];
      choice = { x: (s.a[0] + s.b[0]) / 2 - w / 2, y: (s.a[1] + s.b[1]) / 2 - h / 2, w, h };
    }
    placed.push(choice);
    t.label = choice;
  }
}

/** Checks the three rules; returns the list of faults (empty if all is well). */
export function checkRouting(boxes: Record<string, Box>, connections: Connection[], paths: Record<string, Path>, reserved: Segment[] = []): string[] {
  const faults: string[] = [];
  const target = new Map(connections.map((l) => [l.id, l.to]));
  for (const l of connections) if (!paths[l.id]) faults.push(`${l.id}: no path`);
  const ids = Object.keys(paths);
  const overlap = (s: Segment, u: Segment) => {
    const hs = s.a[1] === s.b[1], hu = u.a[1] === u.b[1];
    if (hs !== hu) return false;
    if (hs) return s.a[1] === u.a[1] && Math.min(Math.max(s.a[0], s.b[0]), Math.max(u.a[0], u.b[0])) - Math.max(Math.min(s.a[0], s.b[0]), Math.min(u.a[0], u.b[0])) > 1;
    return s.a[0] === u.a[0] && Math.min(Math.max(s.a[1], s.b[1]), Math.max(u.a[1], u.b[1])) - Math.max(Math.min(s.a[1], s.b[1]), Math.min(u.a[1], u.b[1])) > 1;
  };
  for (let m = 0; m < ids.length; m++)
    for (let n = m + 1; n < ids.length; n++) {
      if (target.get(ids[m]) === target.get(ids[n])) continue;
      if (segments(paths[ids[m]].points).some((s) => segments(paths[ids[n]].points).some((u) => overlap(s, u))))
        faults.push(`${ids[m]} and ${ids[n]} (different targets) share a segment`);
    }
  for (const l of connections) {
    const t = paths[l.id];
    if (!t) continue;
    for (const s of segments(t.points)) {
      for (const [id, b] of Object.entries(boxes)) if (id !== l.from && id !== l.to && segmentInRect(s, b, 1)) faults.push(`${l.id} crosses ${id}`);
      for (const r of reserved) if (overlap(s, r)) faults.push(`${l.id} runs along a definition link`);
    }
  }
  for (const l of connections) {
    const e = paths[l.id]?.label;
    if (!e) { if (l.label && paths[l.id]) faults.push(`${l.id}: label missing`); continue; }
    for (const [id, b] of Object.entries(boxes)) if (rectsTouch(e, b)) faults.push(`label of ${l.id} on block ${id}`);
    for (const x of connections) if (x.id !== l.id && paths[x.id] && segments(paths[x.id].points).some((s) => segmentInRect(s, e))) faults.push(`label of ${l.id} on arrow ${x.id}`);
    for (const x of connections) { const f = paths[x.id]?.label; if (x.id !== l.id && f && rectsTouch(e, f)) faults.push(`label of ${l.id} on the label of ${x.id}`); }
    if (!segments(paths[l.id].points).some((s) => segmentInRect(s, e))) faults.push(`label of ${l.id} off its arrow`);
  }
  return [...new Set(faults)];
}
