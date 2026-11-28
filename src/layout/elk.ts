// Trial automatic layout with elkjs ("layered" algorithm, top to bottom).
// Definitions do not go through elk: they are placed afterwards to the left of their block.
import ELK from "elkjs/lib/elk.bundled.js";
import type { Box, LayoutEdge, LayoutResult, NodeToPlace, Side } from "./types.ts";

const elk = new ELK();

export async function layoutWithElk(nodes: NodeToPlace[], edges: LayoutEdge[]): Promise<LayoutResult> {
  const blocks = nodes.filter((n) => !n.defines);
  const ids = new Set(blocks.map((b) => b.id));
  const g = await elk.layout({
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "DOWN",
      "elk.spacing.nodeNode": "60",
      "elk.layered.spacing.nodeNodeBetweenLayers": "70",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.edgeRouting": "ORTHOGONAL",
    },
    children: blocks.map((b) => ({ id: b.id, width: b.w, height: b.h })),
    edges: edges.filter((a) => ids.has(a.from) && ids.has(a.to)).map((a) => ({ id: a.id, sources: [a.from], targets: [a.to] })),
  });
  const boxes: Record<string, Box> = {};
  for (const c of g.children ?? []) boxes[c.id] = { x: c.x ?? 0, y: c.y ?? 0, w: c.width ?? 0, h: c.height ?? 0 };
  const minX = Math.min(...Object.values(boxes).map((b) => b.x));
  const defSides: LayoutResult["defSides"] = {};
  const placed: Box[] = [];
  for (const d of nodes.filter((n) => n.defines)) {
    const target = boxes[d.defines!];
    let y = target ? target.y : 0;
    for (const p of placed) if (y < p.y + p.h + 16 && y + d.h > p.y) y = p.y + p.h + 16;
    const b = { x: minX - d.w - 80, y, w: d.w, h: d.h };
    boxes[d.id] = b;
    placed.push(b);
    defSides[d.id] = { def: "right" as Side, block: "left" as Side };
  }
  const sides: LayoutResult["sides"] = {};
  for (const a of edges) {
    const s = boxes[a.from], t = boxes[a.to];
    if (!s || !t) continue;
    const dx = t.x + t.w / 2 - (s.x + s.w / 2), dy = t.y - (s.y + s.h);
    sides[a.id] = dy > 10 ? (Math.abs(dx) < 20 ? { source: "bottom", target: "top" } : { source: "bottom", target: "top" }) : dx > 0 ? { source: "right", target: "left" } : { source: "left", target: "right" };
  }
  return { boxes, sides, defSides };
}
