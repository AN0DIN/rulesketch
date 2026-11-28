// Comments (a single mechanism), table pages, several modules.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { request } from "node:http";
import { cpSync, mkdtempSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { analyze } from "../src/format/analyze.ts";
import { apply, prepareWrite } from "../src/format/write.ts";
import { loadSketch, checkSeeAcrossModules, findModules } from "../src/format/load.ts";
import { awaitsReply, countAwaited, countOpen, statusOf, allComments, type Comment } from "../src/format/schema.ts";
import { forPage } from "../src/format/diagnostics.ts";
import { start } from "../server/server.ts";

const MODULE = `schema: 1
module: Sample
sections:
  - { id: A, title: A, state: written }
  - { id: B, title: Suppliers, state: written, kind: table }
`;
const A = `section:
  id: A
  title: A
  code: [ { file: a.ts } ]
blocks:
  - id: A.1
    type: action
    text: "The cook orders bread."
    see: [B.bakery]
    to: [ { block: A.2 } ]
    comments:
      - { author: agent, awaits: information, observed: "In the evening, the cook still orders bread.", problem: "Nobody knows if it is intended.", question: "Should bread be ordered after closing?" }
  - id: A.2
    type: action
    text: "The cook stores it."
`;
const B = `table: { id: B, title: Suppliers }
columns:
  - { id: name, title: Supplier }
  - { id: brings, title: "What it brings" }
rows:
  - id: B.bakery
    cells: { name: Bakery, brings: "Bread, twice a day." }
  - id: B.dairy
    cells:
      name: Dairy
      brings: Milk
    comments:
      - { author: agent, awaits: choice, resolved: true, observed: "On Sundays, the dairy still delivers milk.", problem: "It is strange.", question: "Is the dairy closed on Sundays?", options: [ { key: A, text: "Yes, on Sundays.", recommended: true }, { key: B, text: "Leave as is." } ], replies: [ { text: "No, never.", author: owner } ] }
`;
const files = { "module.yaml": MODULE, "A.yaml": A, "B.yaml": B };
const codes = (f: Record<string, string>) => analyze(f).diagnostics.map((d) => d.code);

describe("table page", () => {
  it("reads; the block cites a row", () => {
    const c = analyze(files);
    expect(c.tables.B.rows.map((r) => r.id)).toEqual(["B.bakery", "B.dairy"]);
    expect(c.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });
  it("undeclared column, empty row, duplicate column, id, see", () => {
    expect(codes({ ...files, "B.yaml": B.replace("brings: Milk", "brngs: Milk") })).toContain("TABLE_UNKNOWN_COLUMN");
    expect(codes({ ...files, "B.yaml": B.replace(`{ name: Bakery, brings: "Bread, twice a day." }`, `{ name: "" }`) })).toContain("TABLE_EMPTY_ROW");
    expect(codes({ ...files, "B.yaml": B.replace("  - { id: brings", "  - { id: name, title: x }\n  - { id: brings") })).toContain("TABLE_DUPLICATE_COLUMN");
    expect(codes({ ...files, "B.yaml": B.replace("id: B.dairy", "id: A.1") })).toEqual(expect.arrayContaining(["DUPLICATE_ID", "ID_OUTSIDE_SECTION"]));
    expect(codes({ ...files, "A.yaml": A.replace("see: [B.bakery]", "see: [B.mill]") })).toContain("UNKNOWN_SEE");
    expect(codes({ ...files, "A.yaml": A.replace("see: [B.bakery]", "see: [kitchen:B.bakery]") })).not.toContain("UNKNOWN_SEE"); // other module: seen by the interface
  });
});

describe("comments", () => {
  it("a single mechanism: all the module's comments, open or resolved", () => {
    const p = allComments(analyze(files));
    expect(p.map((x) => [x.ref, x.c.resolved, x.c.awaits])).toEqual([["A.1", false, "information"], ["B.dairy", true, "choice"]]);
    expect(countOpen(p)).toBe(1);
    expect(countAwaited(p)).toBe(1);
    expect(new Set(p.map((x) => x.key)).size).toBe(2);
  });
  it("checked anchors: block arrow, near in the section, on / near on the map", () => {
    const sec = (extra: string) => ({ ...files, "A.yaml": A.replace("  code: [ { file: a.ts } ]", `  code: [ { file: a.ts } ]\n  comments:\n    - ${extra}`) });
    expect(codes(sec(`{ text: "x", near: A.2, at: { dx: 1, dy: 2 } }`))).not.toEqual(expect.arrayContaining([expect.stringMatching(/^COMMENT/)]));
    expect(codes(sec(`{ text: "x", at: { dx: 1, dy: 2 } }`))).toContain("COMMENT_WITHOUT_ANCHOR");
    expect(codes(sec(`{ text: "x", near: A.9, at: { dx: 1, dy: 2 } }`))).toContain("COMMENT_UNKNOWN_ANCHOR");
    expect(codes(sec(`{ text: "x", near: A.2 }`))).toContain("COMMENT_WITHOUT_POSITION");
    const q = `question: "Should bread be ordered after closing?" }`;
    expect(codes({ ...files, "A.yaml": A.replace(q, `question: "Should bread be ordered after closing?", arrow: A.2 }`) })).not.toContain("COMMENT_UNKNOWN_ANCHOR");
    expect(codes({ ...files, "A.yaml": A.replace(q, `question: "Should bread be ordered after closing?", arrow: A.9 }`) })).toContain("COMMENT_UNKNOWN_ANCHOR");
    expect(codes({ ...files, "A.yaml": A.replace(q, `question: "Should bread be ordered after closing?", near: A.2 }`) })).toContain("COMMENT_ANCHOR_NOT_ALLOWED");
    const map = (extra: string) => ({ ...files, "module.yaml": `${MODULE}comments:\n  - ${extra}\n` });
    expect(codes(map(`{ text: "x", on: A }`))).toEqual([]);
    expect(codes(map(`{ text: "x", on: Z }`))).toContain("COMMENT_UNKNOWN_ANCHOR");
    expect(codes(map(`{ text: "x" }`))).toContain("COMMENT_WITHOUT_ANCHOR");
  });
  it("resolved without a reply allowed; \"To decide:\" in the question; unknown author", () => {
    expect(codes({ ...files, "B.yaml": B.replace(`, replies: [ { text: "No, never.", author: owner } ]`, "") })).toEqual([]); // resolved without a reply: set aside, allowed (after confirmation in the tool)
    expect(codes({ ...files, "A.yaml": A.replace(`"Should bread`, `"To decide: should bread`) })).toContain("OPEN_QUESTION_IN_TEXT");
    expect(codes({ ...files, "A.yaml": A.replace("author: agent", "author: robot") })).toContain("SCHEMA");
  });
  it("writing: free in a section (header written as a block), on a row, on the page, on the map", () => {
    const sec = apply(A, { action: "comment_add", comment: { text: "here", author: "owner", near: "A.2", at: { dx: -40, dy: 10 } } });
    expect(sec).toContain(`  code: [ { file: a.ts } ]\n  comments:\n    - { text: "here", author: owner, at: { dx: -40, dy: 10 }, near: "A.2" }\nblocks:`);
    const row = prepareWrite(files, "B.yaml", { action: "comment_add", ref: "B.bakery", comment: { text: "and the croissants?", author: "owner" } });
    expect(analyze({ ...files, "B.yaml": row }).tables.B.rows[0].comments[0].text).toBe("and the croissants?");
    const page = apply(B, { action: "comment_add", comment: { text: "page", author: "owner" } });
    expect(page.split("\n")[0]).toBe(`table: { id: B, title: Suppliers, comments: [ { text: "page", author: owner } ] }`);
    expect(analyze({ ...files, "B.yaml": page }).tables.B.table.comments[0].text).toBe("page");
    const map = apply(MODULE, { action: "comment_add", comment: { text: "map", author: "owner", on: "A", at: { dx: 3, dy: 4 } } });
    expect(analyze({ ...files, "module.yaml": map }).module.comments[0]).toMatchObject({ text: "map", on: "A" });
  });
  it("reply to a row's decision; the rest of the file intact", () => {
    const r = apply(B, { action: "comment_reply", ref: "B.dairy", index: 0, text: "Except on holidays.", author: "owner", date: "2026-11-23" });
    expect(r.split("\n").slice(0, 10)).toEqual(B.split("\n").slice(0, 10));
    expect(analyze({ ...files, "B.yaml": r }).tables.B.rows[1].comments[0].replies.map((x) => x.text)).toEqual(["No, never.", "Except on holidays."]);
  });
});

describe("writing an agent comment: it says what it expects and stands on its own", () => {
  const withC = (c: string) => codes({ ...files, "A.yaml": A.replace(/      - \{ author: agent.*\n/, `      - ${c}\n`) });
  const GOOD = `{ author: agent, awaits: choice, observed: "In the evening, the cook still orders bread.", problem: "It is wasted.", question: "Should the orders stop?", options: [ { key: A, text: "Yes, at 18:00.", recommended: true }, { key: B, text: "Leave as is." } ] }`;
  it("a complete choice gives no diagnostic", () => expect(withC(GOOD)).toEqual([]));
  it("without \"awaits\", free text, incomplete, question without \"?\"", () => {
    expect(withC(GOOD.replace("awaits: choice, ", "").replace(/, options: .*\] \}$/, " }"))).toContain("COMMENT_WITHOUT_AWAITS");
    expect(withC(`{ text: "x", author: agent, awaits: nothing }`)).toEqual(expect.arrayContaining(["COMMENT_AGENT_TEXT", "COMMENT_INCOMPLETE"]));
    expect(withC(`{ author: agent, awaits: nothing, observed: "The cook orders bread." }`)).toEqual([]);
    expect(withC(`{ author: agent, awaits: opinion, observed: "The cook orders bread." }`)).toContain("COMMENT_INCOMPLETE");
    expect(withC(GOOD.replace(`"Should the orders stop?"`, `"Should the orders stop."`))).toContain("COMMENT_QUESTION");
  });
  it("options: 2 or 3, A B C, including \"leave as is\", only one recommended; only for a choice", () => {
    expect(withC(GOOD.replace(`, { key: B, text: "Leave as is." }`, ""))).toContain("COMMENT_OPTIONS");
    expect(withC(GOOD.replace("key: B", "key: C"))).toContain("COMMENT_OPTIONS");
    expect(withC(GOOD.replace("Leave as is.", "No."))).toContain("COMMENT_WITHOUT_STATUS_QUO");
    expect(withC(GOOD.replace(", recommended: true", ""))).toContain("COMMENT_WITHOUT_RECOMMENDATION");
    expect(withC(GOOD.replace("awaits: choice", "awaits: opinion"))).toContain("COMMENT_OPTIONS");
  });
  it("too long, technical name; agent fields forbidden to the owner; owner without text", () => {
    expect(withC(GOOD.replace(`"It is wasted."`, `"${"word ".repeat(36)}"`))).toContain("COMMENT_TOO_LONG");
    expect(withC(GOOD.replace(`"It is wasted."`, `"The field max_load is 6."`))).toContain("COMMENT_TECHNICAL");
    expect(withC(GOOD.replace(`"It is wasted."`, `"See Kitchen.cs."`))).toContain("COMMENT_TECHNICAL");
    expect(withC(`{ text: "x", awaits: choice }`)).toContain("COMMENT_AGENT_FIELD");
    expect(withC(`{ date: "2026-11-23" }`)).toContain("COMMENT_EMPTY");
  });
  it("counters: only what waits for an owner reply", () => {
    const c = (x: Partial<Comment>) => ({ author: "agent", awaits: "choice", resolved: false, replies: [], ...x }) as Comment;
    expect(awaitsReply(c({}))).toBe(true);
    expect(awaitsReply(c({ awaits: "nothing" }))).toBe(false);
    expect(awaitsReply(c({ resolved: true }))).toBe(false);
    expect(awaitsReply(c({ author: "owner", awaits: undefined }))).toBe(false);
    expect(awaitsReply(c({ replies: [{ text: "A", author: "owner" }] }))).toBe(false); // the owner replied: the agent's turn
    expect(awaitsReply(c({ replies: [{ text: "A", author: "owner" }, { text: "?", author: "agent" }] }))).toBe(true);
  });
  it("reply to a comment written as a block: only this comment changes, its formatting stays", () => {
    const src = `section: { id: A, title: A }
blocks:
  - id: A.1
    type: action
    text: "The cook orders bread."
    comments:
      - author: agent
        awaits: opinion
        observed: "The cook orders bread."
        question: "Agreed?"
      - { text: "other", author: owner }
`;
    const r = apply(src, { action: "comment_reply", ref: "A.1", index: 0, text: "Yes.", author: "owner", date: "2026-11-23" });
    expect(r).toBe(src.replace(`        question: "Agreed?"\n`, `        question: "Agreed?"\n        replies: [ { text: "Yes.", author: owner, date: "2026-11-23" } ]\n`));
    const r2 = apply(r, { action: "comment_reply", ref: "A.1", index: 0, text: "And quickly.", author: "owner", date: "2026-11-23" });
    expect(r2).toContain(`        replies: [ { text: "Yes.", author: owner, date: "2026-11-23" }, { text: "And quickly.", author: owner, date: "2026-11-23" } ]\n      - { text: "other"`);
    const r3 = apply(r2, { action: "comment_resolve", ref: "A.1", index: 0, resolved: true });
    expect(r3.split("\n").filter((l) => l.includes("resolved"))).toEqual(["        resolved: true"]);
    expect(apply(r3, { action: "comment_resolve", ref: "A.1", index: 0, resolved: false })).toBe(r2);
    // "Resolve" with input in progress: the reply goes first, then the comment is resolved, in one write
    const r4 = apply(src, { action: "comment_reply", ref: "A.1", index: 0, text: "Yes.", author: "owner", date: "2026-11-23", resolve: true });
    expect(r4).toBe(src.replace(`        question: "Agreed?"\n`, `        question: "Agreed?"\n        replies: [ { text: "Yes.", author: owner, date: "2026-11-23" } ]\n        resolved: true\n`));
  });
});

describe("a decision rewrites the rule; rule status; editing one's comment", () => {
  const SRC = `section: { id: A, title: A, status: provisional }
blocks:
  - id: A.1
    type: action
    text: "The table with the fewest dishes goes first."
    comments:
      - author: agent
        awaits: choice
        observed: "Two tables order in the same minute."
        problem: "The oldest one waits."
        question: "Which one first?"
        options:
          - { key: A, text: "The oldest one.", recommended: true, rule: "The table seated first goes first." }
          - { key: B, text: "Leave as is." }
`;
  const M = `schema: 1\nmodule: Sample\nsections:\n  - { id: A, title: A, state: written }\n`;
  const rep = (option: string, resolve = false) => apply(SRC, { action: "comment_reply", ref: "A.1", index: 0, text: `${option} — x`, author: "owner", date: "2026-11-28", option, resolve });
  it("option with a \"rule\": block text rewritten, block decided, reply written (and resolved if asked)", () => {
    const c = analyze({ "module.yaml": M, "A.yaml": rep("A", true) });
    const b = c.sections.A.blocks[0];
    expect(b).toMatchObject({ text: "The table seated first goes first.", status: "decided" });
    expect(b.comments[0]).toMatchObject({ resolved: true, replies: [{ text: "A — x", author: "owner" }] });
    expect(c.diagnostics.map((x) => x.code)).toEqual(["SECTION_WITHOUT_CODE"]); // section without code: for the agent
  });
  it("\"leave as is\": same text, but decided", () => {
    const b = analyze({ "module.yaml": M, "A.yaml": rep("B") }).sections.A.blocks[0];
    expect(b).toMatchObject({ text: "The table with the fewest dishes goes first.", status: "decided" });
  });
  it("unknown option: refusal", () => expect(() => rep("Z")).toThrow(/Option Z/));
  it("choice settled without applying it: DECISION_NOT_APPLIED, for the agent only (not in the page banner)", () => {
    const without = apply(SRC, { action: "comment_reply", ref: "A.1", index: 0, text: "A", author: "owner", date: "2026-11-28" });
    const d = analyze({ "module.yaml": M, "A.yaml": without }).diagnostics;
    expect(d.map((x) => x.code).sort()).toEqual(["DECISION_NOT_APPLIED", "SECTION_WITHOUT_CODE"]);
    expect(forPage(d)).toEqual([]);
    expect(forPage(analyze({ "module.yaml": M, "A.yaml": SRC.replace("status: provisional ", "code: [] ") }).diagnostics).map((x) => x.code)).not.toContain("SECTION_WITHOUT_CODE");
  });
  it("status of a rule: its own, otherwise the section's, otherwise the module's", () => {
    const c = analyze({ "module.yaml": M + "status: in_code\n", "A.yaml": rep("A") });
    expect(statusOf(c.sections.A.blocks[0], c.sections.A, c.module)).toBe("decided");
    expect(statusOf({}, c.sections.A, c.module)).toBe("provisional");
    expect(statusOf({}, { section: { id: "A", title: "A", code: [], comments: [] } }, c.module)).toBe("in_code");
    expect(codes({ "module.yaml": M, "A.yaml": SRC.replace("status: provisional", "status: maybe") })).toContain("SCHEMA");
  });
  it("the owner edits their comment or reply, not the agent's", () => {
    const src = `section: { id: A, title: A }
blocks:
  - id: A.1
    type: action
    text: "x"
    comments:
      - { text: "the table must be finished", author: owner, replies: [ { text: "actually no", author: owner }, { text: "noted", author: agent } ] }
`;
    const m = apply(src, { action: "comment_edit", ref: "A.1", index: 0, text: "The table must be finished before switching." });
    expect(m).toBe(src.replace(`text: "the table must be finished"`, `text: "The table must be finished before switching."`));
    expect(apply(src, { action: "comment_edit", ref: "A.1", index: 0, reply: 0, text: "Or is it the start?" })).toContain(`replies: [ { text: "Or is it the start?", author: owner }, { text: "noted", author: agent } ]`);
    expect(() => apply(src, { action: "comment_edit", ref: "A.1", index: 0, reply: 1, text: "y" })).toThrow(/owner/);
    expect(() => apply(SRC, { action: "comment_edit", ref: "A.1", index: 0, text: "y" })).toThrow(/owner/);
  });
});

describe("several modules", () => {
  const EX = join(import.meta.dirname, "../examples");
  it("a sample module (sample: true) is hidden from a folder of several modules", () => {
    const m = findModules(EX);
    expect(m.several).toBe(true);
    expect(m.modules.length).toBeGreaterThan(0);
    expect(m.modules.map((x) => x.key)).not.toContain("mini");
    expect(findModules(EX, { withSamples: true }).modules.map((x) => x.key)).toContain("mini");
    expect(findModules(join(EX, "mini"))).toMatchObject({ several: false, modules: [{ key: "mini" }] });
  });
  it("\"see\" to another module: checked when the modules are read together", () => {
    const citing = analyze({ ...files, "A.yaml": A.replace("see: [B.bakery]", "see: [other:B.bakery, other:B.mill, none:B.bakery]") });
    const other = analyze(files);
    checkSeeAcrossModules([{ key: "here", c: citing }, { key: "other", c: other }]);
    expect(citing.diagnostics.filter((d) => d.code === "UNKNOWN_SEE_OTHER_MODULE").map((d) => d.message)).toEqual([
      "\"see\" cites other:B.mill: no row B.mill in module other",
      "\"see\" cites none:B.bakery: no module none opened with this one",
    ]);
  });
  it("the mini example: table, see, open comments", () => {
    const c = loadSketch(findModules(join(EX, "mini")).modules[0].folder);
    expect(Object.keys(c.tables)).toEqual(["Z"]);
    expect(countOpen(allComments(c))).toBe(3);
    expect(countAwaited(allComments(c))).toBe(2); // the simple note (awaits: nothing) does not count
    expect(c.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  let port = 0, close: () => Promise<void>, tmp = "", token = "";
  beforeAll(async () => {
    tmp = mkdtempSync(join(tmpdir(), "multi-"));
    cpSync(join(EX, "mini"), join(tmp, "mini"), { recursive: true });
    cpSync(join(EX, "mini"), join(tmp, "other"), { recursive: true });
    const s = await start(findModules(tmp, { withSamples: true }), { port: 5193 });
    port = s.port;
    token = s.token;
    close = () => s.server.close();
  }, 30000);
  afterAll(() => close?.());
  const call = (path: string, body?: object) =>
    new Promise<{ status: number; json: Record<string, unknown> }>((ok, ko) => {
      const r = request({ host: "127.0.0.1", port, path, method: body ? "POST" : "GET", headers: { Host: `127.0.0.1:${port}`, "Content-Type": "application/json", "X-Rulesketch-Token": token } }, (res) => {
        let t = "";
        res.on("data", (c) => (t += c));
        res.on("end", () => ok({ status: res.statusCode!, json: JSON.parse(t) }));
      });
      r.on("error", ko);
      r.end(body ? JSON.stringify(body) : undefined);
    });

  it("panel: sections, counters and comments of each module", async () => {
    const r = await call("/api/modules");
    const mini = (r.json.modules as { key: string; open: number; sections: { id: string; open: number }[]; comments: unknown[] }[]).find((m) => m.key === "mini")!;
    expect(mini.open).toBe(2);
    expect(mini.sections).toEqual([expect.objectContaining({ id: "L", open: 1 }), expect.objectContaining({ id: "Z", open: 1 })]);
    expect(mini.comments).toHaveLength(4);
  });
  it("comment on the map (module.yaml), in the right module; the author is always the owner", async () => {
    const versions = (await call("/api/sketch?module=other")).json.versions as Record<string, string>;
    expect((await call("/api/write", { section: "", version: versions["module.yaml"], action: "comment_add", on: "L", text: "x" })).status).toBe(422); // without module
    const r = await call("/api/write", { module: "other", section: "", version: versions["module.yaml"], action: "comment_add", on: "L", at: { dx: 5, dy: 6 }, text: "Check this link again.", author: "agent" });
    expect(r.status).toBe(200);
    const c = loadSketch(join(tmp, "other", "rulesketch"));
    expect(c.module.comments[0]).toMatchObject({ text: "Check this link again.", author: "owner", on: "L", at: { dx: 5, dy: 6 } });
    expect(readFileSync(join(tmp, "mini", "rulesketch", "module.yaml"), "utf8")).not.toContain("Check this");
  });
});
