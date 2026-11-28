import { describe, expect, it } from "vitest";
import { analyze } from "../src/format/analyze.ts";
import { countWords, technicalName, nearlyIdentical } from "../src/format/convention.ts";
import { applyReuses, type DisplayedBlock } from "../src/format/reuses.ts";
import { Module } from "../src/format/schema.ts";
import { tableColumns, SMALL_LINE, ROWS_SHOWN, shownRows, approxMeasurer, TABLE_THRESHOLD, blockSize } from "../src/layout/measure.ts";

const MODULE = `schema: 1
module: Sample
sections:
  - { id: A, title: A, state: written, summary: "It does this." }
  - { id: B, title: B, state: written }
memo:
  - { name: "Opening", value: "12:00" }
  - { name: "Seats", value: 10 }
`;
const section = (id: string, blocks: string) => `section: { id: ${id}, title: ${id}, code: [{ file: a.cs }] }\nblocks:\n${blocks}`;
const A = section("A", `  - { id: A.1, type: action, text: "The cook plates the dish." }
  - id: A.D1
    type: definition
    defines: A.1
    term: "Plating time"
    text: "each dish is plated in its own time; all dishes of a table leave together."
    values:
      - { name: "Grill", value: "4 min", effect: "plus a delay specific to each meat" }
`);
const B = (blocks: string) => section("B", `  - { id: B.1, type: action, text: "The cook plates the dessert too." }\n${blocks}`);
const codes = (r: { diagnostics: { code: string }[] }) => r.diagnostics.map((d) => d.code);

describe("format: summary, memo, values, reuse", () => {
  it("reads without diagnostics and keeps the fields", () => {
    const r = analyze({ "module.yaml": MODULE, "A.yaml": A, "B.yaml": B(`  - { id: B.D1, type: definition, defines: B.1, reuses: A.D1 }\n`) });
    expect(r.diagnostics).toEqual([]);
    expect(r.module.sections[0].summary).toBe("It does this.");
    expect(r.module.memo).toEqual([{ name: "Opening", value: "12:00" }, { name: "Seats", value: "10" }]);
    expect(r.sections.A.blocks[1].values[0]).toEqual({ name: "Grill", value: "4 min", effect: "plus a delay specific to each meat" });
  });
  it("a module without the optional fields still reads", () => {
    expect(Module.parse({ schema: 1, module: "M", sections: [{ id: "A", title: "A", state: "written" }] }).memo).toEqual([]);
  });
  it("a reuse shows with the term, text and values of the original, and says where it comes from", () => {
    const r = applyReuses(analyze({ "module.yaml": MODULE, "A.yaml": A, "B.yaml": B(`  - { id: B.D1, type: definition, defines: B.1, reuses: A.D1 }\n`) }));
    const b = r.sections.B.blocks[1] as DisplayedBlock;
    expect([b.term, b.values.length, b.reusedFrom]).toEqual(["Plating time", 1, { ref: "A.D1", section: "A" }]);
  });
  it("reuse pointing to a block that is not a written definition: error", () => {
    const r = analyze({ "module.yaml": MODULE, "A.yaml": A, "B.yaml": B(`  - { id: B.D1, type: definition, defines: B.1, reuses: A.1 }\n`) });
    expect(codes(r)).toEqual(["UNKNOWN_REUSE"]);
  });
});

describe("heaviness limits", () => {
  it("counts words without isolated signs", () => {
    expect(countWords("He walks → to the pass · then ?")).toBe(6);
  });
  it("spots technical names, not ordinary language", () => {
    expect(technicalName("Step → Tick")).toBe("Step → Tick");
    expect(technicalName("context OrderQueue")).toBe("OrderQueue");
    expect(technicalName("calls `Choose`")).toBe("`Choose`");
    expect(technicalName("the cook plates → the waiter serves")).toBeUndefined();
    expect(technicalName("The waiter goes back to the dining room.")).toBeUndefined();
  });
  it("nearly identical: 60% of words in common", () => {
    expect(nearlyIdentical("less than 0.6 m from its place, or path impossible", "less than 0.6 m from its place or if the path is impossible")).toBe(true);
    expect(nearlyIdentical("the grill has four places", "a cook without a station works at the pass")).toBe(false);
  });
  it("each limit gives its diagnostic, with a hint", () => {
    const long = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen";
    const r = analyze({
      "module.yaml": MODULE.replace("It does this.", `${long}.`),
      "A.yaml": A.replace(`text: "The cook plates the dish." }`, `text: "${long}" }`),
      "B.yaml": B(`  - id: B.D1
    type: definition
    defines: B.1
    term: "plating time"
    text: "each dish is plated in its own time; all dishes of a table leave together, calls PlateDish."
  - id: B.D2
    type: definition
    defines: B.1
    term: "Leaving"
    text: "each dish is plated in its own time; all dishes of a table leave together."
  - id: B.D3
    type: definition
    defines: B.1
    term: "Long"
    text: "${long} ${long}"
`),
    });
    expect(codes(r).sort()).toEqual(["BLOCK_TOO_LONG", "DEFINITION_TOO_LONG", "DUPLICATE_DEFINITIONS", "SUMMARY_TOO_LONG", "TECHNICAL_NAME_IN_TEXT", "TERM_DEFINED_TWICE"]);
    expect(r.diagnostics.every((d) => d.hint.length > 20 && d.severity === "warning")).toBe(true);
  });
});

describe("values table in a note", () => {
  const m = approxMeasurer;
  const long = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `Company ${i}`, value: "tranquillity", effect: "slower production" }));
  it("no column narrower than its longest word; the note widens if needed", () => {
    const v = [{ name: "Company", value: "tranquillity", effect: "production" }];
    const { cols } = tableColumns(m, v, 120);
    ["Company", "tranquillity", "production"].forEach((w, i) => expect(cols[i]).toBeGreaterThanOrEqual(m(w, i === 1) * 0.9));
    const t = blockSize(m, "definition", "short.", "P2.D6", "Tastes", "", v);
    expect(t.zone).toBeGreaterThanOrEqual(cols.reduce((a, b) => a + b, 0));
  });
  it("beyond the threshold, the note only shows the first rows", () => {
    expect(shownRows(long(TABLE_THRESHOLD)).hidden).toBe(0);
    expect(shownRows(long(7))).toMatchObject({ hidden: 7 - ROWS_SHOWN });
    expect(blockSize(m, "definition", "x.", "A.D1", "M", "", long(7)).h).toBeLessThan(blockSize(m, "definition", "x.", "A.D1", "M", "", long(TABLE_THRESHOLD)).h + SMALL_LINE * 3);
  });
});
