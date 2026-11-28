import { useMemo, useRef, useState } from "react";
import { Background, Controls, ReactFlow, useReactFlow } from "@xyflow/react";
import type { LoadedSketch } from "../src/format/schema.ts";
import { drawMap } from "./build.ts";
import { nodeTypes } from "./Nodes.tsx";
import { edgeTypes } from "./Arrow.tsx";
import { go, type Route } from "./route.ts";
import { CommentLayer, type Draft } from "./Comments.tsx";
import { placePins, nearest } from "./placement.ts";
import { allComments } from "../src/format/schema.ts";
import { write, useWrite } from "./writing.ts";
import { bounds, useSize, fullView } from "./framing.ts";

export function MapView({ c, route, mode, hideResolved }: { c: LoadedSketch; route: Route; mode: boolean; hideResolved: boolean }) {
  const e = useWrite();
  const [draft, setDraft] = useState<Draft | null>(null);
  const { nodes, edges } = useMemo(() => drawMap(c), [c]);
  const rf = useReactFlow();
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  // The whole map, centred; extra margin for arrows that go around sections.
  const b = bounds(nodes);
  useSize(box, (W, H) => {
    rf.setViewport(fullView({ minX: b.minX - 30, minY: b.minY - 40, maxX: b.maxX + 30, maxY: b.maxY + 30 }, W, H, { margin: 32, zoomMax: 1.1 }));
  }, ready, `${b.minX},${b.minY},${b.maxX},${b.maxY}`);
  const pins = placePins(allComments(c).filter((p) => p.kind === "map"), nodes, edges);
  /** On the map: dropped on a card, attached to the section (on); on empty space, free near the nearest one (near). */
  const drop = (ev: React.MouseEvent, on?: string) => {
    if (!e) return;
    const pos = rf.screenToFlowPosition({ x: ev.clientX, y: ev.clientY });
    const n = on ? nodes.find((x) => x.id === on) : nearest(nodes, pos.x, pos.y);
    if (!n) return;
    const body = { action: "comment_add", [on ? "on" : "near"]: n.id, at: { dx: pos.x - n.position.x, dy: pos.y - n.position.y } };
    setDraft({ x: pos.x, y: pos.y, place: on ? `section ${on}` : `free, near ${n.id}`, send: async (text) => {
      const r = await write(e, "", { ...body, text });
      if (r.ok) setDraft(null);
      return r;
    } });
  };
  return (
    <div ref={box} className={`canvas${mode ? " comment-mode" : ""}`}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onInit={() => setReady(true)}
        onNodeClick={(ev, n) => (mode ? drop(ev, n.id) : go(n.id))}
        onPaneClick={(ev) => (mode ? drop(ev) : draft ? setDraft(null) : route.params.get("comment") && go())}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        minZoom={0.2}
        attributionPosition="top-right"
        forceColorMode="light"
      >
        <Background gap={22} color="#dcdcd8" />
        <Controls position="bottom-right" showInteractive={false} />
      </ReactFlow>
      <CommentLayer pins={pins} open={route.params.get("comment") ?? undefined} e={e} draft={draft} cancelDraft={() => setDraft(null)} hideResolved={hideResolved} />
    </div>
  );
}
