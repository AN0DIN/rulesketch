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
});
