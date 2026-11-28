// Tests of the drift check (src/drift/, tools/drift.ts).
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkDrift } from "../src/drift/drift.ts";
import { fingerprint, findSymbol } from "../src/drift/symbol.ts";
import { loadSketch } from "../src/format/load.ts";

const CS = `namespace N {
  public sealed class Rules {
    // Open = opening time
    public double Open { get; set; } = 12 * 60;
    public double Retry => 10;
  }
  public partial class Kitchen {
    void Tick(D d, double dt) {
      var s = "brace } in a string {";
      if (d.task == null) StartTimer(d); // call BEFORE the definition
      foreach (var x in xs) Tick(x, dt);
    }
    /* StartTimer(d) { in a comment */
    void StartTimer(D d)
    {
      if (a) { b(); }
    }
    static bool Overtime(T t) =>
      t.Phase == 1 && !t.Stuck;
    void Wait(D d) { }
    void Wait(D d, int n) { }
  }
}`;

describe("findSymbol (C#)", () => {
  it("takes the definition, not the call before it", () => {
    const r = findSymbol(CS, "StartTimer", "Kitchen.cs");
    expect(r.found && [r.span.start, r.span.end]).toEqual([14, 17]);
  });
  it("ignores braces in strings and comments", () => {
    const r = findSymbol(CS, "Tick", "Kitchen.cs");
    expect(r.found && [r.span.start, r.span.end]).toEqual([8, 12]);
  });
  it("property with an initial value, property with =>, method with =>", () => {
    const w = findSymbol(CS, "Rules.Open", "Kitchen.cs");
    expect(w.found && [w.span.start, w.span.end]).toEqual([4, 4]);
    const r = findSymbol(CS, "Retry", "Kitchen.cs");
    expect(r.found && r.span.start).toBe(5);
    const o = findSymbol(CS, "Overtime", "Kitchen.cs");
    expect(o.found && [o.span.start, o.span.end]).toEqual([18, 19]);
  });
  it("an assignment in an initializer is not a definition", () => {
    const src = `class S {\n  void F() { var a = new P { Kind = K.Chat, Partner = o, D = 1 }; }\n  V Partner(V v) =>\n    xs.First();\n}`;
    const r = findSymbol(src, "Partner", "s.cs");
    expect(r.found && [r.span.start, r.span.end]).toEqual([3, 4]);
  });
  it("whole class; missing symbol; ambiguous overloads", () => {
    const c = findSymbol(CS, "Rules", "Kitchen.cs");
    expect(c.found && [c.span.start, c.span.end]).toEqual([2, 6]);
    expect(findSymbol(CS, "Nope", "Kitchen.cs")).toEqual({ found: false, reason: "missing" });
    expect(findSymbol(CS, "Wait", "Kitchen.cs")).toEqual({ found: false, reason: "ambiguous", lines: [20, 21] });
    expect(findSymbol(CS, "Kitchen.Open", "Kitchen.cs")).toEqual({ found: false, reason: "missing" });
  });
});

describe("findSymbol (TypeScript, Python)", () => {
  const TS = `const x = compute(1);\nexport function compute(n: number): number {\n  return n;\n}\nexport const RATE: Record<string, number> = { a: 1 };\nclass K {\n  method(a: string): void {\n    compute(2);\n  }\n}`;
  it("function, constant, method", () => {
    const f = findSymbol(TS, "compute", "a.ts");
    expect(f.found && [f.span.start, f.span.end]).toEqual([2, 4]);
    const t = findSymbol(TS, "RATE", "a.ts");
    expect(t.found && t.span.start).toBe(5);
    const m = findSymbol(TS, "K.method", "a.ts");
    expect(m.found && [m.span.start, m.span.end]).toEqual([7, 9]);
  });
  it("Python: def and span by indentation", () => {
    const PY = `def a():\n    return b()\n\ndef b():\n    # comment\n    return 1\nx = 2`;
    const r = findSymbol(PY, "b", "m.py");
    expect(r.found && [r.span.start, r.span.end]).toEqual([4, 6]);
  });
});

describe("fingerprint", () => {
  it("ignores spaces and comments, sensitive to code and displayed texts", () => {
    const a = `void F() {\n  G(1); // note\n  Say("Hello");\n}`;
    expect(fingerprint(`void F() {   G(1);\n\n /* other */ Say("Hello"); }`, "x.cs")).toBe(fingerprint(a, "x.cs"));
    expect(fingerprint(a.replace("G(1)", "G(2)"), "x.cs")).not.toBe(fingerprint(a, "x.cs"));
    expect(fingerprint(a.replace("Hello", "Hi"), "x.cs")).not.toBe(fingerprint(a, "x.cs"));
  });
});

const MINI = join(import.meta.dirname, "..", "examples", "mini");
const readIn = (root: string) => (f: string) => { try { return readFileSync(join(root, f), "utf8"); } catch { return null; } };

describe("checkDrift on examples/mini", () => {
  it("up to date as shipped", () => {
    const cs = checkDrift(loadSketch(join(MINI, "rulesketch")), readIn(MINI));
    expect(cs.map((x) => x.category)).toEqual(["up_to_date", "up_to_date", "up_to_date"]);
  });
  it("detects changed code, lost link, and follows a moved symbol", () => {
    const code = readFileSync(join(MINI, "code", "delivery.ts"), "utf8")
      .replace("// Small fictional", "// added line\n// Small fictional") // everything moves down one line
      .replace("b.loyal ? 50 : 80", "b.loyal ? 40 : 80") // freeThreshold changed
      .replace("ZONE_RATE", "RATES").replace("ZONE_RATE[", "RATES["); // ZONE_RATE renamed
    const cs = checkDrift(loadSketch(join(MINI, "rulesketch")), (f) => (f === "code/delivery.ts" ? code : null));
    const by = Object.fromEntries(cs.map((x) => [x.ref, x]));
    expect(by["L"].category).toBe("code_changed"); // it calls ZONE_RATE → RATES: its text changes too
    const [a, b] = by["L"].sketch_lines!.split("-").map(Number);
    expect(by["L"].code_lines).toBe(`${a + 1}-${b + 1}`); // followed despite the shift
    expect(by["L.3"].category).toBe("link_lost");
    expect(by["L.D2"]).toMatchObject({ category: "code_changed", evidence: `code/delivery.ts:${Number(by["L.D2"].sketch_lines!.split("-")[0]) + 1}` });
  });
});

describe("command pnpm drift", { timeout: 30_000 }, () => {
  const run = (...a: string[]) => {
    try { return { code: 0, out: execFileSync("npx", ["tsx", "tools/drift.ts", ...a], { encoding: "utf8" }) }; }
    catch (e) { const x = e as { status: number; stdout: string }; return { code: x.status, out: x.stdout }; }
  };
  it("0 when up to date; --json; 2 on wrong usage", () => {
    expect(run("examples/mini").code).toBe(0);
    const j = JSON.parse(run("examples/mini", "--json").out);
    expect(j).toMatchObject({ drifts: 0, count: { up_to_date: 3 } });
    expect(run("examples/mini", "--unknown").code).toBe(2);
    expect(run().code).toBe(2);
    expect(run("examples/mini", "--section", "Z").code).toBe(2);
    expect(JSON.parse(run("examples/mini", "--section", "L", "--json").out).count.up_to_date).toBe(3);
  });
  it("1 on a changed copy; --accept rewrites the fingerprint and keeps the comments", () => {
    const tmp = mkdtempSync(join(tmpdir(), "drift-"));
    cpSync(MINI, tmp, { recursive: true });
    const f = join(tmp, "code", "delivery.ts");
    writeFileSync(f, readFileSync(f, "utf8").replace("b.loyal ? 50 : 80", "b.loyal ? 40 : 80"));
    const r = run(tmp, "--json");
    expect(r.code).toBe(1);
    expect(JSON.parse(r.out).findings.find((x: { ref: string }) => x.ref === "L.D2").category).toBe("code_changed");
    expect(run(tmp, "--accept", "L.D2").code).toBe(0);
    expect(readFileSync(join(tmp, "rulesketch", "L.yaml"), "utf8")).toContain("id: L.D2");
  });
  it("--section: a faulty neighbouring section does not block", () => {
    const tmp = mkdtempSync(join(tmpdir(), "drift-"));
    cpSync(MINI, tmp, { recursive: true });
    const m = join(tmp, "rulesketch", "module.yaml");
    writeFileSync(m, readFileSync(m, "utf8") + "  - { id: M, title: \"Neighbour\", state: written }\n");
    writeFileSync(join(tmp, "rulesketch", "M.yaml"), "section: { id: M, title: Neighbour }\nblocks:\n  - { id: M.0, type: question, text: \"no exit?\" }\n");
    expect(run(tmp).code).toBe(2);
    expect(run(tmp, "--section", "L").code).toBe(0);
  });
});
