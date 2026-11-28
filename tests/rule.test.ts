// 0.2.0: the block's small window (history, reach, copy for the agent), the owner's edit leaving a trace,
// and the checks that hunt two inconsistencies (a reuse with another word, a key number that disagrees).
import { describe, expect, it } from "vitest";
import { analyze } from "../src/format/analyze.ts";
import { apply } from "../src/format/write.ts";
import { applyReuses } from "../src/format/reuses.ts";
import { agentReference, historyOf, reachOf } from "../src/format/rule.ts";

const MODULE = `schema: 1
module: Bikes
memo:
  - { name: "Deposit", value: "€150" }
sections:
  - { id: R, title: Rent, state: written }
  - { id: B, title: Bring back, state: written }
`;
const R = `section: { id: R, title: Rent, code: [ { file: "code/rental.ts", symbol: rent } ] }
blocks:
  - id: R.1
    type: action
    text: "The deposit is held."
    trigger: "POST /rentals"
    code: [ { file: "code/rental.ts", symbol: hold } ]
    comments:
      - { author: agent, awaits: nothing, date: "2026-11-27", observed: "The hold now lasts one day." }
      - { author: agent, awaits: choice, date: "2026-11-28", resolved: true, observed: "A short delay costs €2.", problem: "It feels unfair.", question: "Should a short delay be free?", options: [ { key: A, text: "Yes, five minutes.", recommended: true }, { key: B, text: "Nothing changes.", keep: true } ], replies: [ { text: "A — Yes, five minutes.", author: owner } ] }
      - { text: "Still open remark.", author: owner }
  - id: R.D1
    type: definition
    defines: R.1
    term: "Deposit"
    text: "Held, not charged."
    values:
      - { name: "Classic bike", value: "€150" }
`;
const B = `section: { id: B, title: Bring back, code: [ { file: b.ts } ] }
blocks:
  - id: B.0
    type: when
    pace: entry
    text: "The customer comes back."
    to: [ { block: B.1 } ]
  - id: B.1
    type: action
    text: "The deposit is released."
  - id: B.D1
    type: definition
    defines: B.1
    reuses: R.D1
  - id: B.2
    type: next
    target: R.1
`;
const files = { "module.yaml": MODULE, "R.yaml": R, "B.yaml": B };
const codes = (f: Record<string, string>) => analyze(f).diagnostics.map((d) => d.code);

describe("the block's small window", () => {
  const c = analyze(files);
  const shown = { ...c, ...applyReuses(c) };
  const r1 = c.sections.R.blocks[0];
  it("history: agent notices and settled decisions, not open remarks", () => {
    expect(historyOf(r1)).toEqual([
      { date: "2026-11-27", text: "Agent: The hold now lasts one day." },
      { date: "2026-11-28", text: "Should a short delay be free? You answered: A — Yes, five minutes." },
    ]);
  });
  it("also affects: reuses of a definition, the section that leads here, the original of a reuse", () => {
    expect(reachOf(shown, "R", shown.sections.R.blocks[1]).map((x) => [x.section, x.ref])).toEqual([["B", "B.D1"]]);
    expect(reachOf(shown, "R", r1).map((x) => x.text)).toEqual(["Reached from Bring back"]);
    expect(reachOf(shown, "B", shown.sections.B.blocks[2]).map((x) => x.text)).toEqual(["Written once in Rent: edit it there"]);
  });
  it("copy for the agent: id, code links, trigger", () => {
    expect(agentReference(r1, c.sections.R)).toBe("R.1 · code/rental.ts:hold · trigger: POST /rentals");
    expect(agentReference(c.sections.R.blocks[1], c.sections.R)).toBe("R.D1 · code/rental.ts:rent");
  });
});

describe("the owner edits a rule from the page", () => {
  it("the text changes, the rule becomes decided, a resolved comment keeps what it said before", () => {
    const out = apply(B, { action: "text", ref: "B.1", values: { text: "The deposit is released at once." }, owner: { date: "2026-11-28" } });
    const b = analyze({ ...files, "B.yaml": out }).sections.B.blocks[1];
    expect(b).toMatchObject({ text: "The deposit is released at once.", status: "decided" });
    expect(b.comments).toEqual([expect.objectContaining({ author: "owner", resolved: true, date: "2026-11-28", text: "Rewrote the rule. Before, text: The deposit is released." })]);
    expect(historyOf(b).map((h) => h.text)).toEqual(["You: Rewrote the rule. Before, text: The deposit is released."]);
  });
  it("an option chosen in a choice still rewrites without a trace comment (the choice is the trace)", () => {
    const out = apply(B, { action: "text", ref: "B.1", values: { text: "x." } });
    expect(out).not.toContain("Rewrote");
  });
});

describe("hunting inconsistencies", () => {
  it("a reuse that writes another word, or its own text", () => {
    expect(codes(files)).not.toContain("REUSE_OTHER_WORD");
    expect(codes({ ...files, "B.yaml": B.replace("    reuses: R.D1", "    term: \"Late fee\"\n    reuses: R.D1") })).toContain("REUSE_OTHER_WORD");
    expect(codes({ ...files, "B.yaml": B.replace("    reuses: R.D1", "    term: \"Deposit\"\n    reuses: R.D1") })).not.toContain("REUSE_OTHER_WORD");
    expect(codes({ ...files, "B.yaml": B.replace("    reuses: R.D1", "    reuses: R.D1\n    text: \"€2 per quarter.\"") })).toContain("REUSE_OTHER_WORD");
  });
  it("a key number of the map that disagrees with a definition", () => {
    expect(codes(files)).not.toContain("MEMO_DISAGREES");
    expect(codes({ ...files, "module.yaml": MODULE.replace("€150", "€200") })).toContain("MEMO_DISAGREES");
    expect(codes({ ...files, "module.yaml": MODULE.replace(`"Deposit", value: "€150"`, `"Classic bike", value: "€120"`) })).toContain("MEMO_DISAGREES");
  });
});
