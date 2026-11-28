// View framing: computed on the real size of the container, and redone when it changes
// (window resized, browser panel opening). Without this, framing done only once at startup could
// target a temporary size: small map, stuck in the top-left corner.
import { useEffect, useRef, type RefObject } from "react";

export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }

export function bounds(nodes: { position: { x: number; y: number }; width?: number; height?: number }[]): Bounds {
  return {
    minX: Math.min(...nodes.map((n) => n.position.x)),
    minY: Math.min(...nodes.map((n) => n.position.y)),
    maxX: Math.max(...nodes.map((n) => n.position.x + (n.width ?? 0))),
    maxY: Math.max(...nodes.map((n) => n.position.y + (n.height ?? 0))),
  };
}

/** View that shows the whole box, centred, with a margin in pixels. */
export function fullView(b: Bounds, W: number, H: number, o: { margin?: number; zoomMax?: number; zoomMin?: number } = {}) {
  const m = o.margin ?? 40, bw = Math.max(1, b.maxX - b.minX), bh = Math.max(1, b.maxY - b.minY);
  const zoom = Math.max(o.zoomMin ?? 0.2, Math.min(o.zoomMax ?? 1, (W - 2 * m) / bw, (H - 2 * m) / bh));
  return { x: (W - bw * zoom) / 2 - b.minX * zoom, y: (H - bh * zoom) / 2 - b.minY * zoom, zoom };
}

/**
 * Calls `frame(width, height)` as soon as the container has a size, then on every size change,
 * and again when `key` changes (e.g. the extent of the blocks: sections added while the page is open).
 */
export function useSize(box: RefObject<HTMLElement | null>, frame: (W: number, H: number) => void, active = true, key = "") {
  const f = useRef(frame);
  f.current = frame;
  useEffect(() => {
    const el = box.current;
    if (!el || !active) return;
    let last = "", pending = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        const W = el.clientWidth, H = el.clientHeight, size = `${W}x${H}`;
        if (W < 50 || H < 50 || size === last) return;
        last = size;
        f.current(W, H);
      });
    });
    ro.observe(el);
    return () => (ro.disconnect(), cancelAnimationFrame(pending));
  }, [box, active, key]);
}
