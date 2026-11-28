import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { loadSketch, readFiles, findSketchFolder } from "../src/format/load.ts";
import { analyze } from "../src/format/analyze.ts";
import { checkConvention } from "../src/format/convention.ts";
import { CODES, forPage, nextStep } from "../src/format/diagnostics.ts";
import { Block, Module, Section } from "../src/format/schema.ts";
import { displayText } from "../src/format/text.ts";

const root = join(import.meta.dirname, "..");
const MODULE = `schema: 1\nmodule: Sample\nsections:\n  - { id: A, title: A, state: written }\n  - { id: P, title: P, state: planned }\n`;
const codes = (d: { code: string }[]) => d.map((x) => x.code);

describe("schema", () => {
  it("accepts a minimal block and fills the defaults", () => {
    const b = Block.parse({ id: "A.1", type: "action", text: "x" });
    expect(b.to).toEqual([]);
  });
  it("requires schema: 1 in module.yaml", () => {
    expect(Module.safeParse({ schema: 2, module: "M", sections: [{ id: "A", title: "A", state: "written" }] }).success).toBe(false);
  });
  it("keeps code lines as text", () => {
    expect(Block.parse({ id: "A.1", type: "action", text: "x", code: [{ file: "a.cs", lines: 41 }] }).code[0].lines).toBe("41");
  });
});

describe("frozen copy of the kitchen example (tests/fixtures/kitchen-frozen)", () => {
  const c = loadSketch(findSketchFolder(join(root, "tests/fixtures/kitchen-frozen")));
  it("is valid: no diagnostic shown to the owner (\"agent\" warnings may come from checks added since)", () => expect(forPage(c.diagnostics)).toEqual([]));
  it("every section declared written is read; C, R, G are among them", () => {
    const written = c.module.sections.filter((s) => s.state === "written" && s.kind === "flow").map((s) => s.id);
    expect(Object.keys(c.sections).sort()).toEqual([...written].sort());
    expect(written).toEqual(expect.arrayContaining(["C", "R", "G"]));
    expect(Object.keys(c.tables)).toEqual(["K"]);
  });
  it("a planned section, without a file, is not read and causes no error", () => {
    const r = analyze({ "module.yaml": MODULE, "A.yaml": `section: { id: A, title: A, code: [{ file: a.cs }] }\nblocks:\n  - { id: A.1, type: action, text: x }\n` });
    expect(r.diagnostics).toEqual([]);
    expect(Object.keys(r.sections)).toEqual(["A"]);
    expect(r.module.sections.find((s) => s.id === "P")?.state).toBe("planned");
  });
  it("R: 9 blocks and 3 definitions", () => {
    expect(c.sections.R.blocks.filter((b) => b.type !== "definition")).toHaveLength(9);
    expect(c.sections.R.blocks.filter((b) => b.type === "definition")).toHaveLength(3);
  });
});

describe("diagnostics: reading and schema, with line", () => {
  it("unknown key = error, with the key's line and the id", () => {
    const d = analyze({ "module.yaml": MODULE, "A.yaml": `section: { id: A, title: A }\nblocks:\n  - id: A.1\n    type: action\n    text: x\n    ot: []\n` }).diagnostics;
    const x = d.find((x) => x.code === "UNKNOWN_KEY")!;
    expect(x).toMatchObject({ severity: "error", file: "A.yaml", ref: "A.1", line: 6, column: 5 });
    expect(x.message).toContain("ot");
    expect(x.hint).not.toBe("");
  });
  it("duplicate key = error with its line (no silent overwrite)", () => {
    const d = analyze({ "module.yaml": `${MODULE}module: Other\n` }).diagnostics;
    expect(d[0]).toMatchObject({ code: "DUPLICATE_KEY", file: "module.yaml", line: 6 });
  });
  it("broken YAML = error with its line", () => {
    const d = analyze({ "module.yaml": MODULE, "A.yaml": `section: { id: A, title: A }\nblocks:\n  - id: A.1\n   type: [action\n` }).diagnostics;
    expect(d[0].code).toBe("YAML_UNREADABLE");
    expect(d[0].line).toBeGreaterThan(0);
  });
  it("unknown pace: error with its line and the list of values", () => {
    const d = analyze({ "module.yaml": MODULE, "A.yaml": `section: { id: A, title: A }\nblocks:\n  - id: A.0\n    type: when\n    pace: sometimes\n    text: x\n` }).diagnostics;
    expect(d[0]).toMatchObject({ code: "UNKNOWN_PACE", line: 5, ref: "A.0" });
    expect(d[0].message).toContain("continuous, event, scheduled, entry");
  });
  it("unknown type", () => {
    const d = analyze({ "module.yaml": MODULE, "A.yaml": `section: { id: A, title: A }\nblocks:\n  - { id: A.1, type: step, text: x }\n` }).diagnostics;
    expect(d[0]).toMatchObject({ code: "UNKNOWN_TYPE", line: 3, ref: "A.1" });
  });
  it("undeclared YAML file and layout pointing to a missing block", () => {
    const A = `section: { id: A, title: A, code: [ { file: a.cs } ] }\nblocks:\n  - { id: A.1, type: action, text: x }\n`;
    const d = analyze({ "module.yaml": MODULE, "A.yaml": A, "B.yaml": A, "A.layout.json": `{ "A.9": { "x": 1, "y": 2 } }`, "Z.layout.json": "{}" }).diagnostics;
    expect(codes(d).sort()).toEqual(["FILE_NOT_DECLARED", "FILE_NOT_DECLARED", "LAYOUT_UNKNOWN_ID"]);
  });
  it("written section without a file", () => {
    expect(codes(analyze({ "module.yaml": MODULE }).diagnostics)).toEqual(["FILE_MISSING"]);
  });
  it("every code has a severity and a hint", () => {
    for (const [code, c] of Object.entries(CODES)) expect(c.hint.length, code).toBeGreaterThan(10);
  });
  it("the closing sentence says what to do next", () => {
    expect(nextStep([], "x")).toMatch(/^Valid\. Next:/);
    expect(nextStep(analyze({ "module.yaml": MODULE }).diagnostics, "x")).toMatch(/1 error\. Next:/);
  });
});

describe("convention check", () => {
  const ok = [
    { id: "A.0", type: "when", pace: "event", text: "start", trigger: "onClick → open", to: [{ block: "A.1" }] },
    { id: "A.1", type: "question", text: "?", to: [{ block: "A.2", answer: "yes" }, { block: "A.3", answer: "no" }] },
    { id: "A.2", type: "stop", shown: "Blocked" },
    { id: "A.3", type: "next", text: "to P", target: "P" },
    { id: "A.D1", type: "definition", defines: "A.1", term: "m", text: "meaning" },
  ];
  const check = (blocks: unknown[]) =>
    checkConvention({ module: Module.parse({ schema: 1, module: "E", sections: [{ id: "A", title: "A", state: "written" }, { id: "P", title: "P", state: "planned" }] }), sections: { A: Section.parse({ section: { id: "A", title: "A", code: [{ file: "a.cs" }] }, blocks }) } });
  it("passes on a correct sketch", () => expect(check(ok)).toEqual([]));

  const cases: [string, (b: any[]) => void, string][] = [
    ["duplicate id", (b) => (b[3].id = "A.2"), "DUPLICATE_ID"],
    ["question arrow without an answer", (b) => delete b[1].to[0].answer, "ANSWER_MISSING"],
    ["typographic quotes in the text", (b) => (b[3].text = "he says “yes”"), "QUOTES_IN_TEXT"],
    ["straight quotes in the text", (b) => (b[3].text = "he says \"yes\""), "QUOTES_IN_TEXT"],
    ["stop without shown", (b) => delete b[2].shown, "STOP_WITHOUT_SHOWN"],
    ["orphan definition", (b) => (b[4].defines = "A.9"), "DEFINITION_ORPHAN"],
    ["definition not attached", (b) => delete b[4].defines, "DEFINITION_NOT_ATTACHED"],
    ["NEXT to nothing", (b) => (b[3].target = "Z"), "NEXT_TARGET_MISSING"],
    ["NEXT without a target", (b) => delete b[3].target, "NEXT_WITHOUT_TARGET"],
    ["arrow to a missing block", (b) => (b[0].to[0].block = "A.7"), "ARROW_TO_MISSING"],
    ["id outside the section", (b) => (b[3].id = "B.3"), "ID_OUTSIDE_SECTION"],
    ["definition without a term (warning)", (b) => delete b[4].term, "DEFINITION_WITHOUT_TERM"],
    ["reference written to a block of the section, without an arrow", (b) => (b[2].text = "then goes back to A.0."), "ID_CITED_WITHOUT_LINK"],
    ["reference written in \"shown\"", (b) => (b[2].shown = "See A.1"), "ID_CITED_WITHOUT_LINK"],
    ["NEXT to a block of its own section", (b) => (b[3].target = "A.0"), "NEXT_SAME_SECTION"],
    ["NEXT to its own section", (b) => (b[3].target = "A"), "NEXT_SAME_SECTION"],
    ["WHEN without a pace", (b) => delete b[0].pace, "PACE_MISSING"],
    ["pace on a block that is not a WHEN", (b) => (b[2].pace = "continuous"), "PACE_OUTSIDE_WHEN"],
    ["trigger on a block that is not a WHEN", (b) => (b[2].trigger = "x"), "TRIGGER_OUTSIDE_WHEN"],
  ];
  for (const [name, breakIt, expected] of cases) {
    it(`detects: ${name}`, () => {
      const b = structuredClone(ok);
      breakIt(b);
      expect(codes(check(b))).toContain(expected);
    });
  }
  it("accepts a cited id when the arrow exists, and does not confuse A.1 with A.1a or A.10", () => {
    const b = structuredClone(ok);
    b[0].text = "start, then A.1";
    b[2].text = "like A.1a and A.10";
    expect(check(b)).toEqual([]);
  });
  it("accepts a NEXT without text: its target is enough", () => {
    const b = structuredClone(ok);
    b[3].text = "";
    expect(check(b)).toEqual([]);
  });
  it("gives the line of the faulty block in the tests/faulty folder", () => {
    const folder = findSketchFolder(join(root, "tests/faulty"));
    const d = analyze(readFiles(folder)).diagnostics;
    const src = readFileSync(join(folder, "A.yaml"), "utf8").split("\n");
    const x = d.find((x) => x.code === "NEXT_WITHOUT_TARGET")!;
    expect(src[x.line! - 1]).toContain("A.5");
    expect(codes(d)).toEqual(expect.arrayContaining(["MAP_UNKNOWN_SECTION", "ANSWER_MISSING", "QUOTES_IN_TEXT", "DUPLICATE_ID", "STOP_WITHOUT_SHOWN", "DEFINITION_ORPHAN", "NEXT_TARGET_MISSING", "NEXT_WITHOUT_TARGET"]));
  });
});

describe("displayed text", () => {
  it("puts quotes around what the user reads", () => {
    expect(displayText({ shown: "Waiting", text: "the others already do everything." })).toBe("“Waiting” · the others already do everything.");
    expect(displayText({ shown: "Missing…", text: "(the tool)" })).toBe("“Missing…” (the tool)");
  });
});
