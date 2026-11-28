import { describe, expect, it } from "vitest";
import { apply, prepareWrite, Refusal } from "../src/format/write.ts";
import { analyze } from "../src/format/analyze.ts";

const MODULE = `schema: 1\nmodule: Sample\nsections:\n  - { id: A, title: A, state: written }\n`;

// "Before" file: comments, unusual key order, mixed styles.
const BEFORE = `# Header: do not touch
section:
  title: 'Section A'   # title in single quotes
  id: A
  code:
    - { file: "a.cs", lines: "1-2" }

blocks:
  # first block
  - id: A.1
    type: question
    text: Is it raining?   # unquoted
    to: [ { block: A.2, answer: "yes" } ]  # arrow

  - type: stop
    id: A.2
    shown: "Rain"
    comments:
      - { text: "old one", author: owner, resolved: true }
`;

describe("character-exact writing", () => {
  it("add a comment: only one key is added, the rest is identical", () => {
    const after = apply(BEFORE, { action: "comment_add", ref: "A.1", comment: { text: "no, it should…", author: "owner", date: "2026-11-23", at: { dx: 12.4, dy: -3 } } });
    expect(after).toBe(BEFORE.replace(
      `    to: [ { block: A.2, answer: "yes" } ]  # arrow\n`,
      `    to: [ { block: A.2, answer: "yes" } ]  # arrow\n    comments:\n      - { text: "no, it should…", author: owner, date: "2026-11-23", at: { dx: 12, dy: -3 } }\n`,
    ));
  });
  it("add to an existing list, reply, resolve, reopen", () => {
    const a = apply(BEFORE, { action: "comment_add", ref: "A.2", comment: { text: "two", author: "owner" } });
    expect(a).toBe(BEFORE.replace(`resolved: true }\n`, `resolved: true }\n      - { text: "two", author: owner }\n`));
    const b = apply(a, { action: "comment_reply", ref: "A.2", index: 1, text: "yes", author: "owner", date: "2026-11-23" });
    const c = apply(b, { action: "comment_resolve", ref: "A.2", index: 1, resolved: true });
    const read = analyze({ "module.yaml": MODULE, "A.yaml": c }).sections.A.blocks[1].comments[1];
    expect(read).toMatchObject({ text: "two", resolved: true, replies: [{ text: "yes", author: "owner" }] });
    expect(analyze({ "module.yaml": MODULE, "A.yaml": apply(c, { action: "comment_resolve", ref: "A.2", index: 1, resolved: false }) }).sections.A.blocks[1].comments[1].resolved).toBe(false);
  });
  it("removing a comment without replies gives back the original file; with replies, refused", () => {
    const a = apply(BEFORE, { action: "comment_add", ref: "A.1", comment: { text: "a “second” one", author: "owner" } });
    expect(apply(a, { action: "comment_remove", ref: "A.1", index: 0 })).toBe(BEFORE);
    const b = apply(a, { action: "comment_reply", ref: "A.1", index: 0, text: "r", author: "agent", date: "d" });
    expect(() => apply(b, { action: "comment_remove", ref: "A.1", index: 0 })).toThrow(/replies/);
  });
  it("edit the text: only the value changes, the end-of-line comment stays", () => {
    const after = apply(BEFORE, { action: "text", ref: "A.1", values: { text: "Does it rain?" } });
    expect(after).toBe(BEFORE.replace("text: Is it raining?   # unquoted", `text: "Does it rain?"   # unquoted`));
  });
  it("missing field: added at the end of the block", () => {
    const after = apply(BEFORE, { action: "text", ref: "A.2", values: { text: "(weather)" } });
    expect(after).toBe(BEFORE.replace(`resolved: true }\n`, `resolved: true }\n    text: "(weather)"\n`));
  });
  it("the result stays a valid sketch, read back identically", () => {
    const after = apply(BEFORE, { action: "comment_add", ref: "A.1", comment: { text: "x\ny : z", author: "owner", date: "2026-11-23" } });
    const c = analyze({ "module.yaml": MODULE, "A.yaml": after });
    expect(c.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(c.sections.A.blocks[0].comments).toEqual([{ text: "x\ny : z", author: "owner", date: "2026-11-23", resolved: false, replies: [] }]);
  });
  it("unknown block: clear refusal", () => {
    expect(() => apply(BEFORE, { action: "comment_add", ref: "A.9", comment: { text: "x", author: "owner" } })).toThrow(/A.9 not found/);
  });
});

describe("check before writing", () => {
  const f = { "module.yaml": MODULE, "A.yaml": BEFORE };
  it("refuses a text that breaks the convention, and says why", () => {
    try {
      prepareWrite(f, "A.yaml", { action: "text", ref: "A.1", values: { text: "It says “no”" } });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(Refusal);
      expect((e as Refusal).message).toContain("quotes in the text");
      expect((e as Refusal).diagnostics[0].code).toBe("QUOTES_IN_TEXT");
    }
  });
  it("refuses to erase the only text of a block", () => {
    expect(() => prepareWrite(f, "A.yaml", { action: "text", ref: "A.2", values: { shown: "" } })).toThrow(/STOP must say|block without text/);
  });
  it("accepts a valid change", () => {
    expect(prepareWrite(f, "A.yaml", { action: "text", ref: "A.1", values: { text: "Does it rain?" } })).toContain("Does it rain?");
  });
});
