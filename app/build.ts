import { MarkerType, type Edge } from "@xyflow/react";
import { countAwaited, allComments, type LoadedSketch, type Layout, type Section, statusOf, type Status } from "../src/format/schema.ts";
import { browserMeasurer } from "../src/layout/measure.ts";
import { layoutInColumns } from "../src/layout/columns.ts";
import { layoutWithElk } from "../src/layout/elk.ts";
import { applyLayout, sectionEdges, MAP_CARD, mapGeometry, sectionSizes, routeSection, type Geometry } from "../src/layout/geometry.ts";
import type { NodeToPlace, LayoutResult } from "../src/layout/types.ts";
import type { BlockNode, SectionNode } from "./Nodes.tsx";

export type LayoutMode = "columns" | "elk";

const arrowHead = { type: MarkerType.ArrowClosed, width: 18, height: 18, color: "#555" };
const arrowStyle = { stroke: "#555", strokeWidth: 1.3 };

/** Routed arrows (src/layout/routing.ts) -> displayed edges. */
function routedEdges(g: Geometry, labels: Record<string, string | undefined>, extra: (id: string) => Partial<Edge> = () => ({})): Edge[] {
  return g.connections.filter((l) => g.paths[l.id]).map((l) => ({
    id: l.id, source: l.from, target: l.to, type: "arrow", label: labels[l.id], markerEnd: arrowHead, style: arrowStyle,
    data: { points: g.paths[l.id].points, label: g.paths[l.id].label },
    ...extra(l.id),
  }) as Edge);
}

export interface DrawnSection {
  nodes: BlockNode[];
  edges: Edge[];
}

export async function drawSection(sec: Section, layout: Layout | undefined, mode: LayoutMode, selection: string | undefined, sectionTitle: (id: string) => string | undefined, rowOf?: (ref: string) => string | undefined, moduleStatus?: Status): Promise<DrawnSection> {
  const sizes = sectionSizes(sec, browserMeasurer, sectionTitle);
  const toPlace: NodeToPlace[] = sec.blocks.map((b) => ({ id: b.id, w: sizes.get(b.id)!.w, h: sizes.get(b.id)!.h, defines: b.type === "definition" ? b.defines : undefined }));
  const edges = sectionEdges(sec);
  const r: LayoutResult = mode === "elk" ? await layoutWithElk(toPlace, edges) : layoutInColumns(toPlace, edges);
  applyLayout(r, layout, edges);
  const g = routeSection(sec, r, browserMeasurer);

  const sel = selection ? sec.blocks.find((b) => b.id === selection) : undefined;
  const linked = new Set<string>();
  if (sel?.type === "definition" && sel.defines) linked.add(sel.defines);
  if (sel) for (const b of sec.blocks) if (b.type === "definition" && b.defines === sel.id) linked.add(b.id);

  const nodes: BlockNode[] = sec.blocks.map((b) => {
    const t = sizes.get(b.id)!, bx = r.boxes[b.id];
    return {
      id: b.id, type: "block", position: { x: bx.x, y: bx.y }, width: t.w, height: t.h,
      data: { block: b, w: t.w, h: t.h, zone: t.zone, selected: b.id === selection, linked: linked.has(b.id), reference: b.type === "next" || b.type === "definition" ? sectionTitle : undefined, rowOf, status: b.type === "next" ? undefined : statusOf(b, sec, { status: moduleStatus }) },
      draggable: false, connectable: false,
    };
  });
  const labels = Object.fromEntries(sec.blocks.flatMap((b) => b.to.map((l) => [`${b.id}>${l.block}`, l.answer])));
  const out = routedEdges(g, labels);
  for (const b of sec.blocks) {
    if (b.type === "definition" && b.defines && r.defSides[b.id]) {
      const c = r.defSides[b.id];
      const active = linked.has(b.id) || b.id === selection;
      out.push({
        id: `def:${b.id}`, source: b.defines, target: b.id, sourceHandle: `s-${c.block}`, targetHandle: `t-${c.def}`, type: "straight",
        style: { stroke: active ? "#1f1f1f" : "#888", strokeWidth: active ? 2 : 1.2, strokeDasharray: "4 4" }, selectable: false,
      });
    }
  }
  return { nodes, edges: out };
}

export function drawMap(c: LoadedSketch): { nodes: SectionNode[]; edges: Edge[] } {
  const g = mapGeometry(c, browserMeasurer);
  const pins = allComments(c);
  const nodes: SectionNode[] = c.module.sections.map((s) => {
    const sec = c.sections[s.id];
    const tab = c.tables?.[s.id];
    const nb = sec?.blocks.filter((b) => b.type !== "definition").length ?? 0;
    const nd = sec?.blocks.filter((b) => b.type === "definition").length ?? 0;
    const detail = tab ? `table · ${tab.rows.length} row${tab.rows.length === 1 ? "" : "s"}` : sec ? `written · ${nb} block${nb === 1 ? "" : "s"}${nd ? ` · ${nd} definition${nd === 1 ? "" : "s"}` : ""}` : s.state === "written" ? `${s.file ?? `${s.id}.yaml`} unreadable: see the errors` : "planned";
    const b = g.boxes[s.id] ?? { x: 0, y: 0 };
    return {
      id: s.id, type: "section", position: { x: b.x, y: b.y }, width: MAP_CARD.w, height: MAP_CARD.h,
      data: {
        id: s.id, title: s.title, written: !!(sec || tab), detail, summary: s.summary, hasError: !sec && !tab && s.state === "written", table: s.kind === "table",
        open: countAwaited(pins.filter((p) => p.section === s.id || (p.kind === "map" && p.c.on === s.id))),
      },
      draggable: false, connectable: false,
    };
  });
  const labels = Object.fromEntries(c.module.map.links.map((l, i) => [`c${i}`, l.text]));
  const doubles = new Set(c.module.map.links.flatMap((l, i) => (l.double ? [`c${i}`] : [])));
  const edges = routedEdges(g, labels, (id) => (doubles.has(id) ? { markerStart: arrowHead } : {}));
  return { nodes, edges };
}
