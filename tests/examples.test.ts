// The real examples (examples/*) evolve with the owner's answers: they are only checked here through
// properties that hold for any sketch. Tests that need precise content use tests/fixtures/
// (frozen copy) or examples/mini (sample module).
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { loadSketch, checkSeeAcrossModules, findModules } from "../src/format/load.ts";
import { definitionFaults, mapGeometry, sectionGeometry } from "../src/layout/geometry.ts";
import { approxMeasurer } from "../src/layout/measure.ts";
import { checkRouting } from "../src/layout/routing.ts";

const read = (dir: string) => {
  const list = findModules(join(import.meta.dirname, dir), { withSamples: true }).modules.map((m) => ({ ...m, c: loadSketch(m.folder) }));
  checkSeeAcrossModules(list); // modules opened together, as with "pnpm dev <folder>"
  return list;
};
const modules = [...read("../examples"), ...read("../examples/showcase").map((m) => ({ ...m, key: `showcase/${m.key}` }))];

describe("real examples: properties that hold for any sketch", () => {
  it("there are examples", () => expect(modules.length).toBeGreaterThan(0));
  for (const { key, c } of modules) {
    describe(key, () => {
      it("readable and valid check (no errors; warnings are allowed)", () => {
        expect(c.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      });
      it("every section declared written is read", () => {
        const written = c.module.sections.filter((s) => s.state === "written").map((s) => s.id).sort();
        expect([...Object.keys(c.sections), ...Object.keys(c.tables)].sort()).toEqual(written);
      });
      const title = (id: string) => c.module.sections.find((s) => s.id === id)?.title;
      it("map: arrows without shared segments or crossings, labels clear", () => {
        const g = mapGeometry(c, approxMeasurer);
        expect(checkRouting(g.boxes, g.connections, g.paths, g.reserved)).toEqual([]);
      });
      for (const id of Object.keys(c.sections)) {
        it(`section ${id}: arrows and definition dotted lines`, () => {
          const g = sectionGeometry(c.sections[id], c.layouts[id], approxMeasurer, title);
          expect(checkRouting(g.boxes, g.connections, g.paths, g.reserved)).toEqual([]);
          expect(definitionFaults(c.sections[id], g.r)).toEqual([]);
        });
      }
    });
  }
});
