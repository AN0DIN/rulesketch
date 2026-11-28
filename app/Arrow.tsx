import { BaseEdge, EdgeLabelRenderer, type EdgeProps } from "@xyflow/react";
import type { Point } from "../src/layout/routing.ts";

/** SVG path of a right-angled polyline, rounded corners. */
function svgPath(pts: Point[], radius = 6): string {
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], [cx, cy] = pts[i + 1];
    const r = Math.min(radius, Math.hypot(bx - ax, by - ay) / 2, Math.hypot(cx - bx, cy - by) / 2);
    const ux = Math.sign(bx - ax), uy = Math.sign(by - ay), vx = Math.sign(cx - bx), vy = Math.sign(cy - by);
    d += ` L${bx - ux * r},${by - uy * r} Q${bx},${by} ${bx + vx * r},${by + vy * r}`;
  }
  const z = pts.at(-1)!;
  return `${d} L${z[0]},${z[1]}`;
}

/** Arrow whose path and label position are computed in advance (src/layout/routing.ts). */
export function Arrow(p: EdgeProps) {
  const data = (p.data ?? {}) as { points?: Point[]; label?: { x: number; y: number; w: number; h: number } };
  if (!data.points || data.points.length < 2) return null;
  const e = data.label;
  return (
    <>
      <BaseEdge id={p.id} path={svgPath(data.points)} markerEnd={p.markerEnd} markerStart={p.markerStart} style={p.style} />
      {p.label && e && (
        <EdgeLabelRenderer>
          <div className="edge-label nodrag nopan" style={{ transform: `translate(-50%, -50%) translate(${e.x + e.w / 2}px, ${e.y + e.h / 2}px)` }}>
            {p.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const edgeTypes = { arrow: Arrow };
