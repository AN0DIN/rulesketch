# Changelog

## Unreleased

- **Layout: fewer crossings, no arrow going up unless it is a loop.** Each trigger of a section opens its own band in the starting column, below the previous flow (before, later "When…" blocks were stacked in the second column, among the exits of the first one). A block reached from several places sits below all of them. A shortcut along the main column runs down its left side, away from the exits, and a definition of its start moves to the right; a definition no longer stands below a block whose arrow leads further down. An arrow coming back to the main column lower down enters its target from the side. On the map, every starting section sits in the first column, and two arrows skipping sections of the same row go on opposite sides. The router draws short arrows before long ones and counts crossing an arrow or a dotted line as expensive. Measured on 28 sections and maps (examples and a real project): crossings 21 → 1, bends 124 → 57, arrows going against the flow 1 → 0, routing faults (label on an arrow, dotted line through a note) 3 → 0, no section worse. `pnpm audit:layout <folders>` prints these measures.
- **A `when` block says when in its first words** ("When the waiter enters…", "Every night at 2:00…"; "Quand…" in French), so the owner knows a block starts something without opening the legend. A writing rule in the guide and the skills, not a check: `pnpm check` stays free of words of any language. Examples migrated.
- **"Leave as is" is a field, not words**: the option that leaves things as they are carries `keep: true`, and its text says what stays in the sketch's language. The page adds the "Leave as is" label. `pnpm check` no longer looks for English words (`COMMENT_WITHOUT_STATUS_QUO`: exactly one `keep: true`; new `COMMENT_KEEP_WITH_RULE`). Examples migrated.
- **Clicking an option answers at once**: no more filling the reply box then sending. The chosen option is highlighted and the others are locked; the text box takes any other answer.
- **One sketch per topic to decide**: `rulesketch-from-code` and `rulesketch-design` keep a decision that spans several code modules in one sketch, with code links into each module, instead of splitting it between per-module sketches.
- **A design document the owner points to counts as decided** in `rulesketch-from-code`: only the gaps between it and the code become questions.
- **One-off test of `rulesketch-to-code`** (`pnpm eval:to-code`, `evals/to-code/`): two `claude -p` turns on a copy of `examples/mini` with scripted owner answers, graded without an LLM. Run by hand, never in `pnpm test` or CI.
- **A coded decision is no longer "written soon"**: `DECISION_NOT_APPLIED` accepts a block `in_code` whose comment is resolved, as `rulesketch-to-code` leaves it. Before, following the skill left a warning and the page drew the coded block as pending.
- `rulesketch-to-code` never deletes a comment, even a wrong one: it answers it, then resolves it.

## 0.2.0 — 2026-11-28

What the owner sees is reduced to what they decide; finding contradictions becomes the agent's job.

- **Rule state by styling**: no more "already in code" tag on every block. In the product: plain. Chosen by the agent: dashed orange outline. Decided by the owner, not coded yet: green outline with ✓. Answered but not rewritten yet: dotted green, "written soon".
- **The side panel is replaced by a small window** next to the clicked block: comment, history of settled decisions and agent notices, what else the rule touches (reuses, sections leading here), edit text, copy for the agent (id, code links, trigger).
- **Editing a rule's text from the page marks it decided** and leaves a resolved owner comment with the previous text.
- **Table pages are removed** (`kind: table`, `see`, cross-module citations): a list the owner decides goes into a definition's `values`; other lists stay in the code. Old files get an error that says how to migrate.
- **Hunting inconsistencies**: a seven-check list in the writing guide, run by every skill that writes; two new checks, `REUSE_OTHER_WORD` (error) and `MEMO_DISAGREES` (agent warning).
- The owner's page shows errors only; warnings stay in `pnpm check`. Ids are small and grey; `trigger` and code links are no longer drawn; a `next` to a block shows the target's section and text; definitions show all their values.
- Examples migrated: the kitchen menu became the replacement pairs of `R.D3`; `examples/showcase` added.


## 0.1.0 — 2026-11-28

First public version.

- Local web app: map of sections, flow sections, table pages, Figma-like comments, multiple-choice questions whose chosen option rewrites the rule, rule status (decided, provisional, already in code).
- Sketch format `schema: 1` (YAML, one file per section), described in `docs/format.md`.
- `pnpm check`: one check for reading, format and writing conventions, shared by the CLI, the server and the page.
- `pnpm drift`: compares the code links of a sketch with the code (symbol found, code changed, link lost).
- Five agent skills in `skills/`, installed with `pnpm skills:install`.
- Example: `examples/kitchen`.
