---
name: rulesketch-sync
description: Catches a rulesketch sketch (folder rulesketch/ with module.yaml) up with the code after the code moved ahead - finds code links that changed or were lost with pnpm drift, rewrites outdated blocks, and asks the owner only when the meaning of a rule changed. Use when asked "is the sketch up to date?", "catch the sketch up with the code", "sync the sketch", after code changes in a module that has a sketch, or before applying a sketch to code.
---

# Catch the sketch up with the code

The mechanical part is one command: it finds each symbol, refreshes its lines, compares the fingerprint. You keep the judgement: what each gap means for the owner.

## When not to use

- The project has no `rulesketch/module.yaml`: nothing to sync (suggest rulesketch-from-code only if the rules are delicate).
- You want to know whether the **code is right**: this only says whether sketch and code diverged.

## Before you start

`<rs>` = the rulesketch folder: two levels above the real path of this file (`realpath` of this SKILL.md, then `../..`); ask if not found. `<project>` = the folder that contains `rulesketch/module.yaml`. `<code>` = the code root, if it is not `<project>`. Use absolute paths. Read `<rs>/docs/writing-guide.md` before writing anything in a sketch, and `<rs>/docs/format.md` for the fields.

## Steps

1. `pnpm --dir <rs> check <project>`. Format errors first (drift refuses an invalid sketch, exit 2).
2. `pnpm --dir <rs> drift <project> [--root <code>] --json`. Exit 0 no gap, 1 gaps, 2 misuse. It modifies nothing.
3. For each finding (the `file:line` proof is in the report; open it):
   - `up_to_date`: nothing (moved lines are normal).
   - `code_changed`: read the symbol **and** the section's blocks.
     a. the change does not touch what the sketch says (internal rename, reorganisation) → `--accept <id>`;
     b. the code now does something else that the owner can notice → rewrite the block to match the code, `status: in_code`, and add an `awaits: opinion` comment ("The product now does X instead of Y. Keep it?"). If the block was `decided`, do not rewrite it: the code contradicts a decision, list it as code to fix (rulesketch-to-code);
     c. the change is invisible to the user → rewrite only if the block became false, without asking;
     d. unsure → case b.
     Accept the fingerprint (`--accept`) once the block says true.
   - `link_lost`: find where the code went (renamed, moved). Found: fix `file`/`symbol`, rerun. Gone: say so, keep the link, propose marking the rule as removed. Never delete a link silently.
   - `ambiguous_symbol`: use `Class.Name`.
   - `no_fingerprint`: first sync. Check the blocks say true, then `--update`.
   - `lines_only`: propose a `symbol`; a line number does not survive edits.
4. Look for **code without a block** (the command cannot see it): in each linked symbol, a condition or a text shown to the user that the sketch does not mention. Add it as a `provisional` block with an `awaits: opinion` comment only if the owner would want to decide it; otherwise list it.
5. Set `sync` on each section: `up_to_date`, `code_ahead` or `sketch_ahead` (open owner decisions not yet coded), with `checked_on` (today).
6. **Hunt** (writing guide, "Before you hand over": seven checks; each hit becomes an agent comment on its block), then `pnpm --dir <rs> check <project>` until green. A product that contradicts the sketch (a number, a text) is a question for the owner, not a silent fix of either side.
7. **Reply**: one table per section (finding, id, `file:line`, what you did); then what waits for the owner, and the "Hunted" line.

## Rules

- What the command says is not up for debate; what you conclude is. Keep the two apart in your reply.
- Symbol search works without a language parser for C#, Java, TypeScript/JavaScript, Go, Rust, C/C++, Python. Limits: overloads, macros, generated code. Before reporting a link as lost, check the file yourself.
