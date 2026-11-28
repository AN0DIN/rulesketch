// Full geometry of a section or of the map: sizes, positions, arrow routing.
// Pure module: the same function serves the display and the geometry test.
import type { Block, LoadedSketch, Layout, Section } from "../format/schema.ts";
import type { DisplayedBlock } from "../format/reuses.ts";
import { nextDetail, nextReference, displayText } from "../format/text.ts";
import { blockSize, type Measurer } from "./measure.ts";
import { sidesFromPositions, layoutInColumns } from "./columns.ts";
import { routeArrows, type ShapedBox, type Shape, type Connection, type Segment, type Path } from "./routing.ts";
import type { LayoutEdge, NodeToPlace, LayoutResult } from "./types.ts";

export const SHAPE_OF: Record<Block["type"], Shape> = { question: "diamond", when: "pointed", stop: "pointed", next: "chevron", action: "rect", definition: "rect" };
export const LABEL_HEIGHT = 16;

/** "defined in K · Kitchen (K.K8)" line of a reused definition, otherwise empty. */
export function definitionOrigin(b: Block, sectionTitle: (id: string) => string | undefined): string {
  const o = (b as DisplayedBlock).reusedFrom;
  return o ? `defined in ${o.section}${sectionTitle(o.section) ? ` · ${sectionTitle(o.section)}` : ""} (${o.ref})` : "";
}

/** Text measured and shown in the shape. */
export function blockText(b: Block, sectionTitle: (id: string) => string | undefined): string {
  if (b.type === "next") return [nextReference(b, sectionTitle), nextDetail(b)].filter(Boolean).join("\n");
  return b.type === "definition" ? b.text : displayText(b);
}

export function sectionSizes(sec: Section, m: Measurer, sectionTitle: (id: string) => string | undefined) {
  return new Map(sec.blocks.map((b) => [b.id, blockSize(m, b.type, blockText(b, sectionTitle), b.id, b.term, b.type === "when" ? b.trigger : definitionOrigin(b, sectionTitle), b.type === "definition" ? b.values : [])]));
}

export function sectionEdges(sec: Section): LayoutEdge[] {
  return sec.blocks.flatMap((b) => b.to.map((l) => ({ id: `${b.id}>${l.block}`, from: b.id, to: l.block })));
}

/** Adjustments from the side file <section>.layout.json: positions imposed, sides recomputed. */
export function applyLayout(r: LayoutResult, layout: Layout | undefined, edges: LayoutEdge[]) {
  const moved = new Set<string>();
  for (const [id, p] of Object.entries(layout ?? {})) if (r.boxes[id]) { Object.assign(r.boxes[id], p); moved.add(id); }
  if (!moved.size) return;
  Object.assign(r.sides, sidesFromPositions(r.boxes, edges.filter((a) => moved.has(a.from) || moved.has(a.to))));
}

/** Dotted definition links, when they are straight: reserved (no arrow runs along them). */
export function definitionLinks(sec: Section, r: LayoutResult): Segment[] {
  const out: Segment[] = [];
  for (const b of sec.blocks) {
    const c = r.defSides[b.id], d = r.boxes[b.id], target = b.defines ? r.boxes[b.defines] : undefined;
    if (!c || !d || !target) continue;
    if (c.def === "right" || c.def === "left") {
      const y = Math.round(target.y + target.h / 2), [l, rt] = c.def === "right" ? [d, target] : [target, d];
      if (Math.abs(d.y + d.h / 2 - y) < 2) out.push({ a: [Math.round(l.x + l.w), y], b: [Math.round(rt.x), y] });
    } else {
      const x = Math.round(target.x + target.w / 2), [t, b2] = c.def === "top" ? [target, d] : [d, target];
      if (Math.abs(d.x + d.w / 2 - x) < 2) out.push({ a: [x, Math.round(t.y + t.h)], b: [x, Math.round(b2.y)] });
    }
  }
  return out;
}

/** Middle of one side of a box (where the interface attaches the dotted line). */
const middle = (b: { x: number; y: number; w: number; h: number }, c: string): [number, number] =>
  c === "left" ? [b.x, b.y + b.h / 2] : c === "right" ? [b.x + b.w, b.y + b.h / 2] : c === "top" ? [b.x + b.w / 2, b.y] : [b.x + b.w / 2, b.y + b.h];

/** Does segment [p, q] enter the rectangle (inset by `r` px)? Liang-Barsky clipping. */
function cutsRect(p: [number, number], q: [number, number], b: { x: number; y: number; w: number; h: number }, r = 1): boolean {
  let t0 = 0, t1 = 1;
  const dx = q[0] - p[0], dy = q[1] - p[1];
  for (const [pp, qq] of [[-dx, p[0] - (b.x + r)], [dx, b.x + b.w - r - p[0]], [-dy, p[1] - (b.y + r)], [dy, b.y + b.h - r - p[1]]]) {
    if (pp === 0) { if (qq < 0) return false; continue; }
    const t = qq / pp;
    if (pp < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    if (t0 > t1) return false;
  }
  return t1 - t0 > 1e-9;
}

/** Definition dotted lines (drawn straight, possibly slanted): none crosses another block. */
export function definitionFaults(sec: Section, r: LayoutResult): string[] {
  const out: string[] = [];
  for (const b of sec.blocks) {
    const c = r.defSides[b.id], d = r.boxes[b.id], target = b.defines ? r.boxes[b.defines] : undefined;
    if (b.type !== "definition" || !c || !d || !target) continue;
    const p = middle(target, c.block), q = middle(d, c.def);
    for (const [id, x] of Object.entries(r.boxes))
      if (id !== b.id && id !== b.defines && cutsRect(p, q, x)) out.push(`dotted line of ${b.id} crosses ${id}`);
  }
  return out;
}

export interface Geometry {
  r: LayoutResult;
  boxes: Record<string, ShapedBox>;
  connections: Connection[];
  paths: Record<string, Path>;
  reserved: Segment[];
}

/** Arrow routing of a section whose positions are known. */
export function routeSection(sec: Section, r: LayoutResult, m: Measurer): Geometry {
  const boxes: Record<string, ShapedBox> = {};
  for (const b of sec.blocks) if (r.boxes[b.id]) boxes[b.id] = { ...r.boxes[b.id], shape: SHAPE_OF[b.type] };
  const back = new Set(r.backEdges ?? []);
  const connections: Connection[] = sec.blocks.flatMap((b) =>
    b.to.filter((l) => boxes[l.block]).map((l) => {
      const id = `${b.id}>${l.block}`;
      return { id, from: b.id, to: l.block, prefer: r.sides[id], back: back.has(id), label: l.answer ? { w: Math.ceil(m(l.answer)) + 8, h: LABEL_HEIGHT } : undefined };
    }),
  );
  const reserved = definitionLinks(sec, r);
  return { r, boxes, connections, paths: routeArrows(boxes, connections, reserved), reserved };
}

/** Full geometry of a section, column layout. */
export function sectionGeometry(sec: Section, layout: Layout | undefined, m: Measurer, sectionTitle: (id: string) => string | undefined): Geometry & { sizes: ReturnType<typeof sectionSizes> } {
  const sizes = sectionSizes(sec, m, sectionTitle);
  const toPlace: NodeToPlace[] = sec.blocks.map((b) => ({ id: b.id, w: sizes.get(b.id)!.w, h: sizes.get(b.id)!.h, defines: b.type === "definition" ? b.defines : undefined }));
  const edges = sectionEdges(sec);
  const r = layoutInColumns(toPlace, edges);
  applyLayout(r, layout, edges);
  return { ...routeSection(sec, r, m), sizes };
}

export const MAP_CARD = { w: 280, h: 100 }; // title + summary (three lines at most)

export function mapGeometry(c: LoadedSketch, m: Measurer): Geometry {
  const edges: LayoutEdge[] = c.module.map.links.map((l, i) => ({ id: `c${i}`, from: l.from, to: l.to }));
  const r = layoutInColumns(c.module.sections.map((s) => ({ id: s.id, ...MAP_CARD })), edges, { spine: false, centerRoot: true, gapX: 160, gapY: 54 });
  applyLayout(r, c.layouts.map, edges);
  const boxes: Record<string, ShapedBox> = {};
  for (const s of c.module.sections) if (r.boxes[s.id]) boxes[s.id] = { ...r.boxes[s.id], shape: "rect" };
  const connections: Connection[] = c.module.map.links.map((l, i) => ({
    id: `c${i}`, from: l.from, to: l.to, prefer: r.sides[`c${i}`],
    label: l.text ? { w: Math.ceil(m(l.text)) + 8, h: LABEL_HEIGHT } : undefined,
  }));
  return { r, boxes, connections, paths: routeArrows(boxes, connections), reserved: [] };
}
