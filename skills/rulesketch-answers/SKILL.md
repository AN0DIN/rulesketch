---
name: rulesketch-answers
description: Turns the owner's answers and comments in a rulesketch sketch (folder rulesketch/ with module.yaml) into written rules - rewrites the blocks, sets their status, aligns the blocks a decision contradicts, closes what is settled - without touching the code. Use when the owner says "I answered the questions", "apply my answers to the sketch", "take my comments into account", or when pnpm check reports DECISION_NOT_APPLIED.
---

# Answers into rules

The owner decides in the tool: clicking an option answers at once and marks the block `decided`; an option with a `rule` also rewrites its text. Everything else (free-text replies, information given, opinions, the owner's own comments, the blocks a decision contradicts) is yours.

## When not to use

- The owner wants the code changed: that is rulesketch-to-code (it calls this skill's steps for the sketch part).
- No open comment has an owner reply and no owner comment is open: say there is nothing to apply.

## Before you start

`<rs>` = the rulesketch folder: two levels above the real path of this file (`realpath` of this SKILL.md, then `../..`); ask if not found. `<project>` = the folder that contains `rulesketch/module.yaml`. `<code>` = the code root, if it is not `<project>`. Use absolute paths. Read `<rs>/docs/writing-guide.md` before writing anything in a sketch, and `<rs>/docs/format.md` for the fields.

## Steps

1. `pnpm --dir <rs> check <project> --json`. List: every `DECISION_NOT_APPLIED`; every agent comment whose last reply is the owner's; every open owner comment (`author: owner`, not `resolved`).
2. For each, decide what it changes **in the rules** (not in the code):
   - choice answered: the block text follows the chosen option (its `rule`, or your rewrite if the owner completed it in words), `status: decided`;
   - information or opinion: write it in the block or a `definition` (with value and unit), so the question is not asked again; `decided` if the owner stated it;
   - owner comment: if it asks for a change, make it (`decided`); if it is a question, reply with an `author: agent` reply in plain words; if it reveals a new open point, add an agent comment (`awaits: choice`).
3. **Unclear reply** (off-topic, contradicts another decision, "it depends"): do not guess. Add an agent reply that restates the question more simply, and leave the comment open.
4. **Ripple**: find the other blocks the decision contradicts (same module, and the sections that reuse a definition it changed). Align them, mark them `provisional`, and add an `awaits: opinion` comment quoting the decision. The owner can also rewrite a rule directly in the page: the block is then `decided` and carries a resolved owner comment "Rewrote the rule. Before, …": ripple it the same way.
5. **Close** what is settled: add a reply `{ text: "Written in <block id>.", author: agent, date }`, then `resolved: true`. Never delete a comment or an owner reply.
6. **Hunt** (writing guide, "Before you hand over": seven checks; each hit becomes an agent comment on its block), then `pnpm --dir <rs> check <project>` until green.
7. **Reply**: one line per decision (comment → block rewritten), the blocks aligned and waiting for the owner's opinion, the replies you could not interpret, and the "Hunted" line.
