import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { loadSketch, findSketchFolder } from "../src/format/load.ts";
import { definitionFaults, mapGeometry, sectionGeometry } from "../src/layout/geometry.ts";
import { approxMeasurer } from "../src/layout/measure.ts";
import { routeArrows, checkRouting } from "../src/layout/routing.ts";

// Frozen copy: the loops and ids tested here do not move when the real example evolves (see tests/examples.test.ts).
const c = loadSketch(findSketchFolder(join(import.meta.dirname, "fixtures/kitchen-frozen")));
const title = (id: string) => c.module.sections.find((s) => s.id === id)?.title;

describe("arrow routing: geometric rules", () => {
  it("map: no arrow shared between different targets, labels clear", () => {
    const g = mapGeometry(c, approxMeasurer);
    expect(checkRouting(g.boxes, g.connections, g.paths, g.reserved)).toEqual([]);
  });
  for (const id of Object.keys(c.sections)) {
    it(`section ${id}`, () => {
      const g = sectionGeometry(c.sections[id], c.layouts[id], approxMeasurer, title);
      expect(checkRouting(g.boxes, g.connections, g.paths, g.reserved)).toEqual([]);
      expect(definitionFaults(c.sections[id], g.r)).toEqual([]);
    });
  }
  it("mini example: section L", () => {
    const m = loadSketch(findSketchFolder(join(import.meta.dirname, "../examples/mini")));
    const g = sectionGeometry(m.sections.L, m.layouts.L, approxMeasurer, () => undefined);
    expect(checkRouting(g.boxes, g.connections, g.paths, g.reserved)).toEqual([]);
  });
  it("R: the loop R.4 → R.1 goes around the side", () => {
    const g = sectionGeometry(c.sections.R, undefined, approxMeasurer, title);
    for (const id of ["R.4>R.1"]) {
      expect(g.connections.find((l) => l.id === id)?.back, id).toBe(true);
      const pts = g.paths[id].points;
      // does not arrive from the top of the target (where downward arrows arrive)
      const target = g.boxes[id.split(">")[1]];
      expect(pts.at(-1)![1] > target.y + 1, id).toBe(true);
    }
  });
  it("the checker detects a shared segment, a crossing and a misplaced label", () => {
    const boxes = { A: { x: 0, y: 0, w: 100, h: 50, shape: "rect" as const }, B: { x: 300, y: 0, w: 100, h: 50, shape: "rect" as const }, C: { x: 300, y: 200, w: 100, h: 50, shape: "rect" as const }, M: { x: 150, y: -100, w: 50, h: 400, shape: "rect" as const } };
    const connections = [{ id: "ab", from: "A", to: "B", label: { w: 30, h: 16 } }, { id: "ac", from: "A", to: "C" }];
    const wrong = { ab: { points: [[100, 25], [250, 25], [250, 25], [300, 25]] as [number, number][], label: { x: 85, y: 0, w: 30, h: 16 } }, ac: { points: [[100, 25], [250, 25], [250, 225], [300, 225]] as [number, number][] } };
    const d = checkRouting(boxes, connections, wrong);
    expect(d.some((x) => x.includes("share a segment"))).toBe(true);
    expect(d.some((x) => x.includes("crosses M"))).toBe(true);
    expect(d.some((x) => x.includes("label of ab on block A"))).toBe(true);
    // and the router itself goes around M and separates the two arrows
    const t = routeArrows(boxes, connections);
    expect(checkRouting(boxes, connections, t)).toEqual([]);
  });
  it("a long arrow is routed after the short ones and goes around them instead of cutting them", () => {
    // A (top) must reach D (bottom); B → C is a short exit lying across the straight way down the right side
    const boxes = { A: { x: 0, y: 0, w: 100, h: 50, shape: "rect" as const }, B: { x: 0, y: 120, w: 100, h: 50, shape: "rect" as const }, C: { x: 220, y: 120, w: 100, h: 50, shape: "rect" as const }, D: { x: 0, y: 240, w: 100, h: 50, shape: "rect" as const } };
    const connections = [{ id: "A>D", from: "A", to: "D", prefer: { source: "right" as const, target: "right" as const } }, { id: "B>C", from: "B", to: "C" }, { id: "A>B", from: "A", to: "B" }, { id: "B>D", from: "B", to: "D" }];
    const t = routeArrows(boxes, connections);
    expect(checkRouting(boxes, connections, t)).toEqual([]);
    const h = (s: { a: number[]; b: number[] }) => s.a[1] === s.b[1];
    const segs = (id: string) => t[id].points.slice(1).map((b, i) => ({ a: t[id].points[i], b }));
    const crosses = segs("A>D").some((s) => segs("B>C").some((u) => h(s) !== h(u) && (() => { const [hh, v] = h(s) ? [s, u] : [u, s]; return v.a[0] > Math.min(hh.a[0], hh.b[0]) && v.a[0] < Math.max(hh.a[0], hh.b[0]) && hh.a[1] > Math.min(v.a[1], v.b[1]) && hh.a[1] < Math.max(v.a[1], v.b[1]); })()));
    expect(crosses).toBe(false);
  });
  it("the checker detects a definition's dotted line crossing a block", () => {
    const sec = { section: { id: "A", title: "A" }, blocks: [{ id: "A.1", type: "action", text: "x" }, { id: "A.2", type: "action", text: "y" }, { id: "A.D", type: "definition", term: "m", text: "z", defines: "A.1" }] } as never;
    const boxes = { "A.1": { x: 0, y: 0, w: 100, h: 50 }, "A.2": { x: 0, y: 100, w: 100, h: 50 }, "A.D": { x: 0, y: 200, w: 100, h: 50 } };
    const r = { boxes, sides: {}, defSides: { "A.D": { def: "top" as const, block: "bottom" as const } } };
    expect(definitionFaults(sec, r)).toEqual(["dotted line of A.D crosses A.2"]);
    r.boxes["A.D"] = { x: 200, y: 0, w: 100, h: 50 };
    r.defSides["A.D"] = { def: "left", block: "right" } as never;
    expect(definitionFaults(sec, r)).toEqual([]);
  });
});
