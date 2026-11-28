// Where to draw each comment pin, and what a click in comment mode attaches to.
// Positions in the format are relative to an anchor (block, arrow, section card): the layout
// is recomputed on every render, the pin follows its anchor.
import type { Edge, Node } from "@xyflow/react";
import type { PlacedComment } from "../src/format/schema.ts";
import type { PositionedPin } from "./Comments.tsx";

type NodeBox = Pick<Node, "id" | "position" | "width" | "height">;

/** Point halfway (in length) along a polyline. */
export function midpoint(points: [number, number][]): { x: number; y: number } {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  let rest = lengths.reduce((a, b) => a + b, 0) / 2;
  for (let i = 0; i < lengths.length; i++) {
    if (rest <= lengths[i]) {
      const t = lengths[i] ? rest / lengths[i] : 0;
      return { x: points[i][0] + (points[i + 1][0] - points[i][0]) * t, y: points[i][1] + (points[i + 1][1] - points[i][1]) * t };
    }
    rest -= lengths[i];
  }
  return { x: points[0][0], y: points[0][1] };
}

/**
 * Pins of a canvas (section or map). Without `at`, an attached pin goes to the top-right corner of its anchor
 * (the next ones to its left); an arrow pin, at the middle of the arrow.
 */
export function placePins(list: PlacedComment[], nodes: NodeBox[], edges: Edge[]): PositionedPin[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const stacked = new Map<string, number>();
  const out: PositionedPin[] = [];
  for (const p of list) {
    const anchor = p.kind === "map" ? (p.c.on ?? p.c.near) : p.ref ?? p.c.near;
    const n = anchor ? byId.get(anchor) : undefined;
    if (p.c.arrow && p.ref) {
      const a = edges.find((x) => x.id === `${p.ref}>${p.c.arrow}`);
      const pts = (a?.data as { points?: [number, number][] } | undefined)?.points;
      if (pts?.length) {
        const m = midpoint(pts);
        out.push({ p, ...m });
        continue;
      }
    }
    if (!n) continue;
    if (p.c.at) {
      out.push({ p, x: n.position.x + p.c.at.dx, y: n.position.y + p.c.at.dy });
      continue;
    }
    const k = stacked.get(n.id) ?? 0;
    stacked.set(n.id, k + 1);
    out.push({ p, x: n.position.x + (n.width ?? 0) - 4 - k * 28, y: n.position.y + 2 });
  }
  return out;
}

/** Node nearest to a point (distance to the edge of its box). */
export function nearest(nodes: NodeBox[], x: number, y: number): NodeBox | undefined {
  let best: NodeBox | undefined, d = Infinity;
  for (const n of nodes) {
    const w = n.width ?? 0, h = n.height ?? 0;
    const dx = Math.max(n.position.x - x, 0, x - n.position.x - w), dy = Math.max(n.position.y - y, 0, y - n.position.y - h);
    const dd = Math.hypot(dx, dy);
    if (dd < d) (d = dd), (best = n);
  }
  return best;
}
