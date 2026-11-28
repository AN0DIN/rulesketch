import { useEffect, useRef, useState } from "react";
import { Background, Controls, ReactFlow, useReactFlow } from "@xyflow/react";
import type { LoadedSketch, Section } from "../src/format/schema.ts";
import { drawSection, type LayoutMode, type DrawnSection } from "./build.ts";
import { nodeTypes } from "./Nodes.tsx";
import { edgeTypes } from "./Arrow.tsx";
import { Panel, PANEL_WIDTH } from "./Panel.tsx";
import { go, type Route } from "./route.ts";
import { CommentLayer, type Draft } from "./Comments.tsx";
import { placePins, nearest } from "./placement.ts";
import { allComments } from "../src/format/schema.ts";
import { write, useWrite } from "./writing.ts";
import { bounds, useSize, fullView } from "./framing.ts";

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
    drawSection(sec, c.layouts[id], layout, route.block, (x) => c.module.sections.find((s) => s.id === x)?.title, (v) => Object.keys(c.tables ?? {}).find((t) => c.tables[t].rows.some((l) => l.id === v)), c.module.status).then((d) => !cancelled && setDrawing(d));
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
    const visibleW = W - (route.block ? PANEL_WIDTH : 0);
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
    const visibleW = W - PANEL_WIDTH;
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
          <Controls position="bottom-right" showInteractive={false} style={{ marginRight: route.block ? PANEL_WIDTH + 12 : undefined }} />
        </ReactFlow>
      )}
      {drawing && <CommentLayer pins={pins} open={route.params.get("comment") ?? undefined} e={e} draft={draft} cancelDraft={() => setDraft(null)} hideResolved={hideResolved} />}
      {block && <Panel key={block.id} block={block} sec={sec} c={c} close={() => go(id)} />}
    </div>
  );
}
