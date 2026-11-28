// Builds evals/to-code/fixture/ from examples/mini: the agent's questions are added, then the owner
// answers them exactly as the page does (same operations as app/Comments.tsx, applied by
// src/format/write.ts with its convention check). Run again only when examples/mini or the format changes:
//   pnpm tsx evals/to-code/make-fixture.ts
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { commentLine, prepareWrite, type Operation } from "../../src/format/write.ts";

const here = dirname(fileURLToPath(import.meta.url));
const source = join(here, "../../examples/mini");
const fixture = join(here, "fixture");
const DATE = "2026-11-27";

rmSync(fixture, { recursive: true, force: true });
cpSync(source, fixture, { recursive: true });
const files: Record<string, string> = {
  "module.yaml": readFileSync(join(fixture, "rulesketch/module.yaml"), "utf8"),
  "L.yaml": readFileSync(join(fixture, "rulesketch/L.yaml"), "utf8"),
};
const run = (op: Operation) => (files["L.yaml"] = prepareWrite(files, "L.yaml", op));

// 1. The agent's questions (as the rulesketch-design skill would write them), added at the end of the block.
//    The page cannot add an agent comment (comment_add needs a text), so they are inserted as YAML.
const agent = (ref: string, c: Record<string, unknown>) => {
  const src = files["L.yaml"];
  const start = src.indexOf(`  - id: ${ref}\n`);
  if (start < 0) throw new Error(`Block ${ref} not found`);
  const next = src.indexOf("\n  - id: ", start + 1);
  let end = next < 0 ? src.length : next;
  while (src[end - 1] === "\n") end--; // before the blank lines between blocks
  if (src.slice(start, end).includes("\n    comments:")) throw new Error(`${ref} already has comments: add by hand`);
  const yaml = `\n    comments:\n      - ${commentLine({ author: "agent", date: "2026-11-26", ...c })}`;
  files["L.yaml"] = src.slice(0, end) + yaml + src.slice(end);
};

agent("L.D3", {
  awaits: "choice",
  observed: "Paul orders 10.5 kg for the countryside. He pays €2 more than for 10 kg, as much as for 15 kg.",
  problem: "Half a kilo too many costs as much as five.",
  question: "How should the surcharge count the weight above 10 kg?",
  options: [
    { key: "A", text: "€1 per started kilo above 10 kg.", recommended: true, rule: "above 10 kg, €1 per started kilo." },
    { key: "B", text: "€2 per started 5 kg step.", keep: true },
  ],
});
agent("L.2a", {
  awaits: "choice",
  observed: "Marc reaches the threshold in the countryside. He reads only “Free delivery” and does not know he saved €7.",
  problem: "The customer does not see what free delivery saves them.",
  question: "Should the free delivery message say how much is saved?",
  options: [
    { key: "A", text: "Yes: say the amount saved.", recommended: true, rule: "fee set to zero; the message says the amount saved." },
    { key: "B", text: "The message stays “Free delivery”.", keep: true },
  ],
});
agent("L.1a", {
  awaits: "opinion",
  observed: "Inès's island basket weighs 32 kg. She reads “Too heavy for island delivery” and leaves without ordering.",
  problem: "She does not know that removing 2 kg would be enough.",
  question: "I suggest adding how many kilos to remove, for example “: remove 2 kg”. OK?",
});

// 2. The owner answers in the page. Index = position of the comment in the block's list.
//    L.D3: click on option A (has a rule: the block is rewritten, status decided).
run({ action: "comment_reply", ref: "L.D3", index: 0, text: "A — €1 per started kilo above 10 kg.", author: "owner", date: DATE, option: "A" });
//    L.DZ: click on the keep option B (status decided, text unchanged).
run({ action: "comment_reply", ref: "L.DZ", index: 0, text: "B — Nothing changes.", author: "owner", date: DATE, option: "B" });
//    L.2a: free answer in the text box (no option: DECISION_NOT_APPLIED stays).
run({ action: "comment_reply", ref: "L.2a", index: 0, text: "Neither: keep “Free delivery” and add, in parentheses, how much the customer saves.", author: "owner", date: DATE });
//    L.1a: opinion accepted.
run({ action: "comment_reply", ref: "L.1a", index: 0, text: "OK", author: "owner", date: DATE });

writeFileSync(join(fixture, "rulesketch/L.yaml"), files["L.yaml"]);
writeFileSync(
  join(fixture, "rulesketch/module.yaml"),
  files["module.yaml"].replace(/^# .*\n# .*\n/, "# Fixture of evals/to-code: examples/mini after the owner answered in the page (see make-fixture.ts).\n"),
);
console.log(`Fixture written: ${fixture}`);
