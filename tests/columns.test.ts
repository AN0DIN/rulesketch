import { describe, expect, it } from "vitest";
import { layoutInColumns } from "../src/layout/columns.ts";

// Small graphs: we look at which blocks fall in the starting column (the spine).
const nodes = (ids: string[], defs: Record<string, string> = {}) => ids.map((id) => ({ id, w: 100, h: 50, defines: defs[id] }));
const edges = (links: [string, string][]) => links.map(([from, to]) => ({ id: `${from}>${to}`, from, to }));
function spine(ids: string[], links: [string, string][]) {
  const r = layoutInColumns(nodes(ids), edges(links));
  const x0 = r.boxes[ids[0]].x;
  return ids.filter((id) => r.boxes[id].x === x0);
}

describe("column layout: the spine", () => {
  it("follows the last listed arrow (writing convention) when the branches are equal", () => {
    // Q: yes → F (end), no → G (end)
    expect(spine(["Q", "F", "G"], [["Q", "F"], ["Q", "G"]])).toEqual(["Q", "G"]);
  });
  it("a detour that comes back goes to the right, even if it is longer", () => {
    expect(spine(["Q", "A", "B", "C", "S", "S2", "S3"], [["Q", "A"], ["A", "B"], ["B", "C"], ["C", "S"], ["Q", "S"], ["S", "S2"], ["S2", "S3"]])).toEqual(["Q", "S", "S2", "S3"]);
  });
  it("a short exit written last does not take the spine if the other branch is much bigger", () => {
    expect(spine(["Q", "A", "B", "C", "D", "X"], [["Q", "A"], ["A", "B"], ["B", "C"], ["C", "D"], ["Q", "X"]])).toEqual(["Q", "A", "B", "C", "D"]);
  });
  it("a step followed by a bypass stays in the spine", () => {
    expect(spine(["Q", "S", "E", "F"], [["Q", "S"], ["Q", "E"], ["E", "S"], ["S", "F"]])).toEqual(["Q", "S", "E", "F"]); // all four in the starting column
  });
  it("the back edge is the arrow that goes up, not the normal step", () => {
    // Q: yes → S, no → E; E → S; S → R; R → E (goes up)
    const r = layoutInColumns(nodes(["Q", "S", "E", "R"]), edges([["Q", "S"], ["Q", "E"], ["E", "S"], ["S", "R"], ["R", "E"]]));
    expect(r.backEdges).toEqual(["R>E"]);
  });
  it("a definition whose neighbouring cell is taken goes to a free cell or an inserted column, aligned", () => {
    const n = nodes(["Q", "A", "B", "C", "DA", "DA2"], { DA: "A", DA2: "A" });
    const r = layoutInColumns(n, edges([["Q", "A"], ["A", "B"], ["Q", "C"], ["A", "C"]]));
    for (const d of ["DA", "DA2"]) {
      const a = r.boxes.A, b = r.boxes[d];
      const aligned = Math.abs(a.x + a.w / 2 - (b.x + b.w / 2)) < 1 || Math.abs(a.y + a.h / 2 - (b.y + b.h / 2)) < 1;
      expect(aligned, d).toBe(true);
    }
  });
  it("each trigger opens its own band in the starting column, below the previous flow", () => {
    // T1 → A → B ; T2 → C → D : two "When…", read one after the other
    const r = layoutInColumns(nodes(["T1", "A", "B", "T2", "C", "D"]), edges([["T1", "A"], ["A", "B"], ["T2", "C"], ["C", "D"]]));
    const x0 = r.boxes.T1.x;
    for (const id of ["A", "B", "T2", "C", "D"]) expect(r.boxes[id].x, id).toBe(x0);
    expect(r.boxes.T2.y).toBeGreaterThan(r.boxes.B.y);
  });
  it("a block reached from two triggers sits below both: no arrow goes up without being a loop", () => {
    // T1 → Q (yes → A, no → R) ; T2 → Q2 (yes → B, no → R)
    const r = layoutInColumns(nodes(["T1", "Q", "R", "A", "T2", "Q2", "B"]), edges([["T1", "Q"], ["Q", "R"], ["Q", "A"], ["T2", "Q2"], ["Q2", "R"], ["Q2", "B"]]));
    expect(r.backEdges).toEqual([]);
    for (const p of ["Q", "Q2"]) expect(r.boxes.R.y, p).toBeGreaterThanOrEqual(r.boxes[p].y);
  });
  it("a shortcut along the spine runs down its left side, away from the exits; a definition of its start goes right", () => {
    // Q1 → S (yes) or Q2 ; Q2 → X2 (stop) or Q3 ; Q3 → X3 (stop) or S
    const n = nodes(["Q1", "Q2", "X2", "Q3", "X3", "S", "D"], { D: "Q1" });
    const r = layoutInColumns(n, edges([["Q1", "S"], ["Q1", "Q2"], ["Q2", "X2"], ["Q2", "Q3"], ["Q3", "X3"], ["Q3", "S"]]));
    expect(r.sides["Q1>S"]).toEqual({ source: "left", target: "left" });
    expect(r.boxes.D.x).toBeGreaterThan(r.boxes.Q1.x);
  });
  it("map: every starting section sits in the first column, their common target to the right", () => {
    const r = layoutInColumns(nodes(["J", "P", "C", "X"]), edges([["J", "X"], ["P", "X"], ["C", "X"]]), { spine: false });
    for (const id of ["P", "C"]) expect(r.boxes[id].x, id).toBe(r.boxes.J.x);
    expect(r.boxes.X.x).toBeGreaterThan(r.boxes.J.x);
  });
  it("two arrows skipping blocks of the same row with interleaved spans go on opposite sides", () => {
    const r = layoutInColumns(nodes(["D", "G", "S", "F"]), edges([["D", "G"], ["D", "S"], ["G", "S"], ["G", "F"], ["S", "F"]]), { spine: false });
    expect(new Set([r.sides["D>S"].source, r.sides["G>F"].source])).toEqual(new Set(["top", "bottom"]));
  });
  it("an arrow coming back to the spine lower down enters the side of its target, not its top", () => {
    // Q: no → E (exit, column 1), yes → A → B ; E → B
    const r = layoutInColumns(nodes(["Q", "E", "A", "B"]), edges([["Q", "E"], ["Q", "A"], ["A", "B"], ["E", "B"]]));
    expect(r.sides["E>B"]).toEqual({ source: "bottom", target: "right" });
  });
  it("a definition does not stand below its block when the block's arrow leads further down", () => {
    const n = nodes(["Q", "E", "A", "B", "DE"], { DE: "E" });
    const r = layoutInColumns(n, edges([["Q", "E"], ["Q", "A"], ["A", "B"], ["E", "B"]]));
    expect(r.boxes.DE.y).toBeLessThan(r.boxes.E.y + r.boxes.E.h);
  });
});
