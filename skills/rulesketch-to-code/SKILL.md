---
name: rulesketch-to-code
description: Extracts from a rulesketch sketch (folder rulesketch/ with module.yaml) the list of rules to code - owner decisions not yet in the code, open owner comments, blocks that no longer match the code - then, ALWAYS after first listing what would have to be guessed and waiting for the owner, codes them. Use when asked "apply the sketch", "code what I decided", "give me the list of rules to implement", "do what section T1 says", or when a sketch changed and the code must follow.
---

# Sketch to code

The sketch is authoritative for the rules it describes. But an agent coding from a sketch follows the flow without error and **guesses** the meaning of undefined words, numbers and rare cases. Hence step 3, mandatory.

## When not to use

- The request does not go through a sketch (ordinary bug fix): work normally.
- The sketch is not up to date with the code: run rulesketch-sync first, otherwise you would apply gaps nobody wanted.
- Nothing decided and not coded, no open owner comment, no difference: say there is nothing to apply.

## Before you start

`<rs>` = the rulesketch folder: two levels above the real path of this file (`realpath` of this SKILL.md, then `../..`); ask if not found. `<project>` = the folder that contains `rulesketch/module.yaml`. `<code>` = the code root, if it is not `<project>`. Use absolute paths. Read `<rs>/docs/writing-guide.md` before writing anything in a sketch, and `<rs>/docs/format.md` for the fields.

## Steps

1. **Validate**: `pnpm --dir <rs> check <project>` then `pnpm --dir <rs> drift <project> [--root <code>]`. An unexplained gap (`code_changed`, `link_lost`): stop and report it.
2. **List the work** (this list alone is the deliverable when the owner asked only for "the list"):
   - every block `status: decided` whose code does not do it yet (read the linked code);
   - every answered agent comment whose answer is not in the code yet (a choice reply starts with the option letter, "A — …");
   - every open owner comment that asks for a change;
   - every block whose text no longer matches the linked code.
   One line each: id, the rule in one sentence as the user will see it, where it lands (`file:symbol`). An unanswered comment is not coded: it waits for the owner.
3. **List what you would have to guess, then WAIT.** Before writing any code, give the owner the points where the sketch is not enough to decide, **reduced to what the end user will see**: exact text of a message, a number, the order of two rules that conflict, a rare case whose outcome changes what they see. For each: id, closed question, your default. Leave out what is invisible (internal names, structure): you decide it and report it. Then **end your turn and wait**. Empty list: say so and go on.
4. **Code**, as close as possible to the existing code, following the answers. Add or adapt a test that replays the rule, with the text shown. Run the project's tests.
5. **Update the sketch**: answers that refine a rule go into the block or a `definition` (see rulesketch-answers); `code` links for new or renamed symbols, then `pnpm --dir <rs> drift <project> [--root <code>] --accept <ids>` (rerun without options: no gap expected); applied comments get a reply `{ text: "Done: <file:line>", author: agent, date }` then `resolved: true`; touched blocks get `status: in_code`; `sync: { status: up_to_date, checked_on: <today> }` on touched sections; `pnpm --dir <rs> check <project>` until green.
6. **Report**, briefly: what was done per item (id → `file:line`), the choices you made alone (step 3, invisible part), the tests run and their result, what was left and why.

## Rules

- Never code before the answer at step 3, even if the answer seems obvious.
- Do not change a rule nobody asked to change. A defect noticed in passing: report it, do not fix it.
- Never delete a comment or an owner reply, even a wrong one: answer it with an `author: agent` reply, then `resolved: true`.
- Do not assume version control: create no branch or commit unless asked.
