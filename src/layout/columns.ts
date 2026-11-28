// "Columns derived from the structure" layout: deterministic, on a grid.
// - The spine (the main path from the start) goes down column 0: it follows the last
//   arrow listed (YAML writing convention), unless another branch is clearly bigger.
// - Other exits go to the right, on the same row if the cell is free.
// - A block reached by several arrows waits until all its predecessors are placed,
//   then sits to their right, at the median height.
// - Definitions go to the left of the spine, or under their block elsewhere; if the cell is taken,
//   in a free neighbouring cell (right, left, above), otherwise in a column inserted on the left:
//   their straight dotted line crosses no block.
// Adding a block only shifts its row and column, not the rest of the drawing.
import type { Box, LayoutEdge, LayoutResult, NodeToPlace, Side } from "./types.ts";

export interface ColumnOptions {
  spine?: boolean; // false: everything goes right (map of sections)
  centerRoot?: boolean;
  gapX?: number;
  gapY?: number;
}

export function layoutInColumns(nodes: NodeToPlace[], edges: LayoutEdge[], o: ColumnOptions = {}): LayoutResult {
  const gapX = o.gapX ?? 130, gapY = o.gapY ?? 46;
  const blocks = nodes.filter((n) => !n.defines);
  const defs = nodes.filter((n) => n.defines);
  const ids = new Set(blocks.map((b) => b.id));
  const outs = new Map<string, string[]>(blocks.map((b) => [b.id, []]));
  const ins = new Map<string, string[]>(blocks.map((b) => [b.id, []]));
  for (const a of edges) {
    if (!ids.has(a.from) || !ids.has(a.to)) continue;
    outs.get(a.from)!.push(a.to);
    ins.get(a.to)!.push(a.from);
  }

  // Back edges (cycles): found by a depth-first walk from the roots. The last arrow listed
  // (the main next step, by convention) is visited first: the arrow that goes back up to a block
  // already on this path becomes the back edge, not the normal step before it.
  const back = new Set<string>();
  {
    const state = new Map<string, number>();
    const visit = (n: string) => {
      state.set(n, 1);
      for (const s of [...outs.get(n)!].reverse()) {
        if (state.get(s) === 1) back.add(`${n}>${s}`);
        else if (!state.has(s)) visit(s);
      }
      state.set(n, 2);
    };
    for (const b of blocks) if (!ins.get(b.id)!.length && !state.has(b.id)) visit(b.id);
    for (const b of blocks) if (!state.has(b.id)) visit(b.id);
  }
  const forward = (n: string) => outs.get(n)!.filter((s) => !back.has(`${n}>${s}`));
  const forwardPreds = (n: string) => ins.get(n)!.filter((p) => !back.has(`${p}>${n}`));

  const cell = new Map<string, [number, number]>(); // id -> [col, row]
  const taken = new Set<string>();
  const put = (id: string, c: number, l: number) => { cell.set(id, [c, l]); taken.add(`${c},${l}`); };
  const free = (c: number, l: number) => !taken.has(`${c},${l}`);
  const firstFree = (c: number, l: number) => { while (!free(c, l)) l++; return l; };

  const roots = blocks.filter((b) => !forwardPreds(b.id).length);
  if (!roots.length && blocks[0]) roots.push(blocks[0]);
  const root = roots[0];
  if (!root) return { boxes: {}, sides: {}, defSides: {} };
  const spine = new Set<string>();
  const waiting = new Set<string>();
  const maxRow = () => Math.max(-1, ...[...cell.values()].map(([, l]) => l));

  // Spreads the flow from the blocks already placed. `force`: a merge point whose predecessors cannot
  // all be placed (cycle) is placed anyway; only once every trigger has had its band.
  const propagate = (force: boolean) => {
    let changed = true;
    while (changed) {
      changed = false;
      const placed = [...cell.entries()].sort((a, b) => a[1][1] - b[1][1] || a[1][0] - b[1][0]);
      for (const [id, [c, l]] of placed) {
        const children = forward(id);
        children.forEach((e, i) => {
          if (cell.has(e)) return;
          if (forwardPreds(e).length > 1) { waiting.add(e); return; }
          // off the spine, the last arrow goes down if the cell below is free
          const last = i === children.length - 1 && o.spine !== false && !spine.has(id);
          if (last && free(c, l + 1)) put(e, c, l + 1);
          else put(e, c + 1, firstFree(c + 1, l));
          changed = true;
        });
      }
      for (const e of [...waiting]) {
        const ps = forwardPreds(e);
        if (cell.has(e) || !ps.every((p) => cell.has(p))) continue;
        // merge point: to the right of most of its predecessors, never above any of them
        // (an arrow that goes up reads as a loop)
        const cs = ps.map((p) => cell.get(p)![0]).sort((a, b) => a - b);
        const ls = ps.map((p) => cell.get(p)![1]).sort((a, b) => a - b);
        const c = cs[Math.floor(cs.length / 2)] + 1;
        put(e, c, firstFree(c, o.spine === false ? ls[Math.floor(ls.length / 2)] : ls.at(-1)!));
        waiting.delete(e);
        changed = true;
      }
      if (!changed && force) {
        // cycle or impossible wait: place the first waiting block anyway
        const e = [...waiting].find((x) => !cell.has(x));
        if (e) {
          const ps = forwardPreds(e).filter((p) => cell.has(p));
          const c = Math.max(0, ...ps.map((p) => cell.get(p)![0])) + 1;
          put(e, c, firstFree(c, Math.min(...ps.map((p) => cell.get(p)![1]))));
          waiting.delete(e);
          changed = true;
        }
      }
    }
  };

  // Each trigger (block nothing leads to) opens its own band, below the previous one, with its spine
  // in column 0: a section with several "When…" reads as several flows stacked, never side by side
  // mixed with the exits of the first one. On the map (spine: false), every starting section sits in
  // column 0, one under the other, and their common targets to the right.
  for (const [n, r] of roots.entries()) {
    if (cell.has(r.id)) continue;
    const top = n === 0 ? 0 : o.spine === false ? firstFree(0, 0) : maxRow() + 1;
    put(r.id, 0, top);
    spine.add(r.id);
    if (o.spine !== false) {
      // The spine follows the LAST arrow listed (writing convention), unless another branch leads to
      // clearly more blocks (more than double): the last one is then only a short exit. Blocks shared by two branches count for the branch that is itself the point where
      // the other comes back: a detour that rejoins the spine goes right, a short exit (NEXT, stop) too.
      const reach = (start: string) => {
        const seen = new Set<string>([start]), stack = [start];
        while (stack.length) for (const s of forward(stack.pop()!)) if (!seen.has(s) && !cell.has(s)) (seen.add(s), stack.push(s));
        return seen;
      };
      // a block also reached from another trigger is not part of this spine: it waits for its last predecessor
      const mine = new Set<string>([r.id]);
      for (const stack = [r.id]; stack.length; ) for (const s of forward(stack.pop()!)) if (!mine.has(s)) (mine.add(s), stack.push(s));
      const band = [r.id];
      let cur = r.id, l = top;
      for (;;) {
        const children = forward(cur).filter((s) => !cell.has(s) && forwardPreds(s).every((p) => mine.has(p)));
        if (!children.length) break;
        const reached = new Map(children.map((e) => [e, reach(e)]));
        const score = (e: string) => {
          const others = children.filter((x) => x !== e).map((x) => reached.get(x)!);
          // return point of another branch, or a branch that itself goes through that point: it carries the flow
          if (others.some((a) => a.has(e)) || children.some((x) => x !== e && reached.get(e)!.has(x))) return reached.get(e)!.size;
          return [...reached.get(e)!].filter((n) => !others.some((a) => a.has(n))).length;
        };
        const last = children[children.length - 1];
        let next = last;
        for (const e of children) if (score(e) > 2 * score(last) + 1 && score(e) > score(next)) next = e;
        put(next, 0, ++l);
        spine.add(next);
        band.push(next);
        cur = next;
      }
      // Pass 1: exits of the spine, to the right, on the same row.
      for (const id of band) {
        const [c, l2] = cell.get(id)!;
        for (const e of forward(id)) if (!cell.has(e) && forwardPreds(e).length <= 1) put(e, c + 1, firstFree(c + 1, l2));
      }
    }
    propagate(false);
  }
  propagate(true);
  // Unlinked blocks: column 1, first free row.
  for (const b of blocks) if (!cell.has(b.id)) put(b.id, 1, firstFree(1, 0));

  // Shortcuts along the spine (an arrow that skips blocks of column 0) run down its left side:
  // the right side holds the exits, which they would otherwise all cut.
  const skips = (a: LayoutEdge) => {
    const s = cell.get(a.from), t = cell.get(a.to);
    return !!s && !!t && s[0] === 0 && t[0] === 0 && t[1] > s[1] + 1 && !back.has(`${a.from}>${a.to}`) && [...Array(t[1] - s[1] - 1)].some((_, i) => !free(0, s[1] + 1 + i));
  };
  const skipEnds = new Set(edges.filter((a) => o.spine !== false && skips(a)).flatMap((a) => [a.from, a.to]));

  // Definitions
  const defSides: LayoutResult["defSides"] = {};
  for (const d of defs) {
    const target = cell.get(d.defines!);
    if (!target) { put(d.id, -1, firstFree(-1, 0)); continue; }
    const [c, l] = target;
    // the left side of a spine block that a shortcut leaves or reaches belongs to the shortcut's lane
    if (c === 0 && skipEnds.has(d.defines!) && free(1, l)) { put(d.id, 1, l); defSides[d.id] = { def: "left", block: "right" }; continue; }
    if (c === 0 && free(-1, l)) { put(d.id, -1, l); defSides[d.id] = { def: "right", block: "left" }; continue; }
    // Free neighbouring cell, so the (straight) dotted line crosses no block: below, right, left, above.
    // Below is skipped when the block's own arrow leads further down: the note would stand in its way.
    const goesDown = forward(d.defines!).some((s) => (cell.get(s)?.[1] ?? -1) > l);
    if (c !== 0 && free(c, l + 1) && !(goesDown && free(c + 1, l))) { put(d.id, c, l + 1); defSides[d.id] = { def: "top", block: "bottom" }; }
    else if (free(c + 1, l)) { put(d.id, c + 1, l); defSides[d.id] = { def: "left", block: "right" }; }
    else if (c > 0 && free(c - 1, l)) { put(d.id, c - 1, l); defSides[d.id] = { def: "right", block: "left" }; }
    else if (l > 0 && free(c, l - 1)) { put(d.id, c, l - 1); defSides[d.id] = { def: "bottom", block: "top" }; }
    else if (c === 0) { put(d.id, -1, firstFree(-1, l)); defSides[d.id] = { def: "right", block: "left" }; }
    else {
      // all neighbouring cells are taken: insert a column just left of the block
      for (const [id, [ci, li]] of cell) if (ci >= c) cell.set(id, [ci + 1, li]);
      taken.clear();
      for (const [ci, li] of cell.values()) taken.add(`${ci},${li}`);
      put(d.id, c, l);
      defSides[d.id] = { def: "right", block: "left" };
    }
  }

  // Grid -> coordinates
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const colWidth = new Map<number, number>(), rowHeight = new Map<number, number>();
  for (const [id, [c, l]] of cell) {
    const n = byId.get(id)!;
    colWidth.set(c, Math.max(colWidth.get(c) ?? 0, n.w));
    rowHeight.set(l, Math.max(rowHeight.get(l) ?? 0, n.h));
  }
  const cols = [...colWidth.keys()].sort((a, b) => a - b);
  const rows = [...rowHeight.keys()].sort((a, b) => a - b);
  const xCol = new Map<number, number>(), yRow = new Map<number, number>();
  let x = 0;
  for (const c of cols) { xCol.set(c, x); x += colWidth.get(c)! + (c === -1 ? gapX * 0.6 : gapX); }
  let y = 0;
  for (let l = 0; l <= Math.max(...rows); l++) { yRow.set(l, y); y += (rowHeight.get(l) ?? 60) + gapY; }

  const boxes: Record<string, Box> = {};
  for (const [id, [c, l]] of cell) {
    const n = byId.get(id)!;
    const cw = colWidth.get(c)!, lh = rowHeight.get(l)!;
    const bx = c === -1 ? xCol.get(c)! + cw - n.w : xCol.get(c)! + (cw - n.w) / 2; // notes pushed against the spine
    boxes[id] = { x: bx, y: yRow.get(l)! + (lh - n.h) / 2, w: n.w, h: n.h };
  }
  if (o.centerRoot) {
    const kids = outs.get(root.id)!.map((s) => boxes[s]).filter(Boolean);
    if (kids.length) {
      const top = Math.min(...kids.map((b) => b.y)), bottom = Math.max(...kids.map((b) => b.y + b.h));
      boxes[root.id].y = (top + bottom) / 2 - boxes[root.id].h / 2;
    }
  }

  // Arrow attachment sides
  const sides: LayoutResult["sides"] = {};
  // arrows that skip blocks of their row go over the top; two of them whose spans interleave would
  // cross there, so the second one goes underneath
  const over: [number, number, number][] = []; // row, first column, last column
  const interleaves = (l: number, a: number, b: number) => over.some(([l2, a2, b2]) => l2 === l && ((a < a2 && a2 < b && b < b2) || (a2 < a && a < b2 && b2 < b)));
  for (const a of edges) {
    const s = cell.get(a.from), t = cell.get(a.to);
    if (!s || !t) continue;
    const [cs, ls] = s, [ct, lt] = t;
    let c: { source: Side; target: Side };
    if (ct === cs && lt > ls && [...Array(lt - ls - 1)].some((_, i) => !free(cs, ls + 1 + i))) c = cs === 0 && o.spine !== false && !back.has(`${a.from}>${a.to}`) ? { source: "left", target: "left" } : { source: "right", target: "right" }; // skips blocks of its column: along the side (left of the spine, where no exit leaves)
    else if (ct === cs && lt > ls) c = { source: "bottom", target: "top" };
    else if (ct > cs && lt === ls && [...Array(ct - cs - 1)].some((_, i) => !free(cs + 1 + i, ls))) {
      if (interleaves(ls, cs, ct)) c = { source: "bottom", target: "bottom" };
      else { c = { source: "top", target: "top" }; over.push([ls, cs, ct]); }
    }
    else if (ct > cs) c = { source: "right", target: "left" };
    else if (ct < cs && lt > ls) c = { source: [...Array(lt - ls)].some((_, i) => !free(cs, ls + 1 + i)) ? "right" : "bottom", target: "right" }; // back to an earlier column, lower: down, then into its side (its top belongs to the step above)
    else if (ct < cs && lt === ls) c = { source: "bottom", target: "br" };
    else if (ct < cs) c = { source: "top", target: "br" };
    else c = { source: "right", target: "right" };
    sides[a.id] = c;
  }
  return { boxes, sides, defSides, backEdges: edges.filter((a) => back.has(`${a.from}>${a.to}`)).map((a) => a.id) };
}

/** Attachment sides deduced from positions (used when positions come from the layout file). */
export function sidesFromPositions(boxes: Record<string, Box>, edges: LayoutEdge[]): LayoutResult["sides"] {
  const sides: LayoutResult["sides"] = {};
  for (const a of edges) {
    const s = boxes[a.from], t = boxes[a.to];
    if (!s || !t) continue;
    if (t.x >= s.x + s.w) {
      // another box in the way? go over the top
      const y0 = Math.min(s.y, t.y), y1 = Math.max(s.y + s.h, t.y + t.h);
      const blocked = Object.entries(boxes).some(([id, b]) => id !== a.from && id !== a.to && b.x < t.x && b.x + b.w > s.x + s.w && b.y < y1 && b.y + b.h > y0);
      sides[a.id] = blocked ? { source: "top", target: "top" } : { source: "right", target: "left" };
    }
    else if (t.x + t.w <= s.x) sides[a.id] = t.y >= s.y + s.h ? { source: "left", target: "top" } : { source: "left", target: "right" };
    else sides[a.id] = t.y >= s.y ? { source: "bottom", target: "top" } : { source: "top", target: "bottom" };
  }
  return sides;
}
