import { useEffect, useRef, useState } from "react";
import { Background, Controls, ReactFlow, useReactFlow } from "@xyflow/react";
import type { LoadedSketch, Section } from "../src/format/schema.ts";
import { drawSection, type LayoutMode, type DrawnSection } from "./build.ts";
import { nodeTypes } from "./Nodes.tsx";
import { edgeTypes } from "./Arrow.tsx";
import { Popover } from "./Popover.tsx";
import { go, type Route } from "./route.ts";
import { CommentLayer, type Draft } from "./Comments.tsx";
import { placePins, nearest } from "./placement.ts";
import { allComments } from "../src/format/schema.ts";
import { write, useWrite } from "./writing.ts";
import { bounds, useSize, fullView } from "./framing.ts";

/** Name of what an id points to: a section's title, or for a block of another section "Title: “shown”" (or its first words). */
export function targetLabel(c: LoadedSketch, x: string): string | undefined {
  const title = c.module.sections.find((s) => s.id === x)?.title;
  if (title) return title;
  for (const [sid, s] of Object.entries(c.sections)) {
    const b = s.blocks.find((y) => y.id === x);
    if (!b) continue;
    const words = b.text.split(/\s+/);
    const what = b.shown ? `“${b.shown}”` : words.length > 7 ? `${words.slice(0, 7).join(" ")}…` : b.text;
    const t = c.module.sections.find((y) => y.id === sid)?.title;
    return t ? `${t}: ${what}` : what;
  }
  return undefined;
}

export function SectionView({ sec, c, route, commentMode: mode, hideResolved }: { sec: Section; c: LoadedSketch; route: Route; commentMode: boolean; hideResolved: boolean }) {
  const e = useWrite();
  const [draft, setDraft] = useState<Draft | null>(null);
  const layout: LayoutMode = route.params.get("layout") === "elk" ? "elk" : "columns";
  const showAll = route.params.has("all");
  const [drawing, setDrawing] = useState<DrawnSection | null>(null);
  const rf = useReactFlow();
  const box = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  const id = sec.section.id;
  const block = route.block ? sec.blocks.find((b) => b.id === route.block) : undefined;

  useEffect(() => {
    let cancelled = false;
    const pending = new Set(c.diagnostics.filter((x) => x.code === "DECISION_NOT_APPLIED" && x.ref).map((x) => x.ref!));
    drawSection(sec, c.layouts[id], layout, route.block, (x) => targetLabel(c, x), c.module.status, pending).then((d) => !cancelled && setDrawing(d));
    return () => {
      cancelled = true;
    };
  }, [sec, c, id, layout, route.block]);

  // Framing: on opening, at the top of the sketch, at a readable size; on a requested block, centred on it.
  // Redone when the window changes size, as long as the user has not moved the view themselves.
  const [ready, setReady] = useState(false);
  const moved = useRef(false);
  const frameOpening = (W: number, H: number) => {
    if (!drawing) return;
    const { minX, minY, maxX, maxY } = bounds(drawing.nodes);
    const visibleW = W;
    if (showAll) return rf.setViewport(fullView({ minX, minY, maxX, maxY }, visibleW, H, { margin: 30 }));
    const z = Math.max(0.62, Math.min(1, (visibleW - 60) / (maxX - minX)));
    let y = 30 - minY * z;
    if (route.block) {
      const n = drawing.nodes.find((x) => x.id === route.block);
      if (n) y = Math.min(y, H / 2 - (n.position.y + (n.height ?? 0) / 2) * z);
    }
    rf.setViewport({ x: Math.max(30 - minX * z, (visibleW - (maxX - minX) * z) / 2 - minX * z), y, zoom: z });
  };
  useSize(box, (W, H) => {
    if (moved.current) return;
    first.current = false;
    frameOpening(W, H);
  }, ready && !!drawing);

  // On a block chosen after opening: only move if the block is outside the visible area.
  useEffect(() => {
    if (!drawing || !box.current || !route.block || first.current) return;
    const W = box.current.clientWidth, H = box.current.clientHeight;
    const visibleW = W;
    const n = drawing.nodes.find((x) => x.id === route.block);
    if (!n) return;
    const v = rf.getViewport(), z = v.zoom;
    const cx = n.position.x + (n.width ?? 0) / 2, cy = n.position.y + (n.height ?? 0) / 2;
    const sx = cx * z + v.x, sy = cy * z + v.y;
    if (sx < 60 || sx > visibleW - 60 || sy < 60 || sy > H - 60) rf.setViewport({ x: -cx * z + visibleW / 2, y: -cy * z + H / 2, zoom: z }, { duration: 250 });
  }, [drawing, route.block, rf]);

  const pins = drawing ? placePins(allComments(c).filter((p) => p.section === id), drawing.nodes, drawing.edges) : [];
  /** Comment mode: a click drops a pin, attached to what is underneath. */
  const drop = (ev: React.MouseEvent, target: { ref?: string; arrow?: string; place: string }, anchor?: { x: number; y: number }) => {
    if (!e) return;
    const pos = rf.screenToFlowPosition({ x: ev.clientX, y: ev.clientY });
    const body: Record<string, unknown> = { action: "comment_add", ref: target.ref, arrow: target.arrow };
    let place = target.place;
    if (!target.ref && drawing) {
      const n = nearest(drawing.nodes, pos.x, pos.y);
      if (!n) return;
      body.near = n.id;
      anchor = n.position;
      place = `free, near ${n.id}`;
    }
    if (anchor) body.at = { dx: pos.x - anchor.x, dy: pos.y - anchor.y };
    setDraft({ x: pos.x, y: pos.y, place, send: async (text) => {
      const r = await write(e, id, { ...body, text });
      if (r.ok) setDraft(null);
      return r;
    } });
  };

  const node = block && drawing?.nodes.find((n) => n.id === block.id);
  /** "Comment" in the block's window: a draft pinned at the block's top right corner. */
  const commentOn = (n: NonNullable<typeof node>) => {
    if (!e) return;
    const w = n.width ?? 0;
    setDraft({ x: n.position.x + w, y: n.position.y, place: n.id, send: async (text) => {
      const r = await write(e, id, { action: "comment_add", ref: n.id, at: { dx: w, dy: 0 }, text });
      if (r.ok) setDraft(null);
      return r;
    } });
  };

  return (
    <div ref={box} className={`canvas${mode ? " comment-mode" : ""}`}>
      {drawing && (
        <ReactFlow
          nodes={drawing.nodes}
          edges={drawing.edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodeClick={(ev, n) => {
            if (mode) return drop(ev, { ref: n.id, place: n.id }, n.position);
            const b = sec.blocks.find((x) => x.id === n.id);
            if (b?.type === "next" && b.target) {
              const targetSection = c.module.sections.some((s) => s.id === b.target) ? b.target : Object.keys(c.sections).find((s) => c.sections[s].blocks.some((x) => x.id === b.target));
              if (targetSection) go(targetSection, targetSection === b.target ? undefined : b.target);
              return;
            }
            go(id, n.id);
          }}
          onEdgeClick={(ev, a) => {
            if (!mode || !a.id.includes(">")) return;
            const [from, to] = a.id.split(">");
            drop(ev, { ref: from, arrow: to, place: `arrow ${from} → ${to}` });
          }}
          onPaneClick={(ev) => (mode ? drop(ev, { place: "free" }) : draft ? setDraft(null) : route.params.get("comment") ? go(id, route.block) : route.block && go(id))}
          onInit={() => setReady(true)}
          onMoveStart={(ev) => {
            if (ev) moved.current = true; // pan or zoom done by the user
          }}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          minZoom={0.15}
          maxZoom={2}
          attributionPosition="top-right"
          forceColorMode="light"
        >
          <Background gap={22} color="#dcdcd8" />
          <Controls position="bottom-right" showInteractive={false} />
        </ReactFlow>
      )}
      {drawing && <CommentLayer pins={pins} open={route.params.get("comment") ?? undefined} e={e} draft={draft} cancelDraft={() => setDraft(null)} hideResolved={hideResolved} />}
      {block && node && !draft && !route.params.get("comment") && (
        <Popover key={block.id} block={block} sec={sec} c={c} box={{ x: node.position.x, y: node.position.y, w: node.width ?? 0, h: node.height ?? 0 }} comment={() => commentOn(node)} close={() => go(id)} />
      )}
    </div>
  );
}
