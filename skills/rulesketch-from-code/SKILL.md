---
name: rulesketch-from-code
description: Creates or refreshes a section of a rulesketch sketch (folder rulesketch/ with module.yaml) from existing code, so a person who does not code can read and correct delicate business rules. Use when asked "make / update the sketch of X", "describe this rule in the sketch", "write section D". Not for documenting a simple function, an API or a UI.
---

# Sketch from code

The sketch describes the **delicate** rules of a module so the owner can **decide**. It is read at a glance, like a hand-drawn diagram. It is not there to check the code: details serve the agent, not the reader, and go into your reply (step 7), not into the YAML.

## When not to use

- Fewer than three branches that depend on each other and no tricky word: a sentence in the code or the ticket is enough.
- A UI, a layout, an API, infrastructure code, or code that changes every day.
In these cases, tell the owner and create nothing.

## Before you start

`<rs>` = the rulesketch folder: two levels above the real path of this file (`realpath` of this SKILL.md, then `../..`); ask if not found. `<project>` = the folder that contains `rulesketch/module.yaml`. `<code>` = the code root, if it is not `<project>`. Use absolute paths. Read `<rs>/docs/writing-guide.md` before writing anything in a sketch, and `<rs>/docs/format.md` for the fields. Read `module.yaml` and the **shortest** section already written (it sets the tone).

## One sketch per topic to decide

A sketch is cut by **what the owner has to decide**, not by code folder. When the delicate rules of a topic live in several code modules and a choice only makes sense seeing them together (an invitation that charges a court the booking module never reserves), keep them in **one sketch for the topic**: one section per moment, each with `code` links into its own module. Do not write one sketch per module and split the question between them. Put the sketch next to the code that carries most of the topic, or in a folder named after the topic.

## Steps

1. **Read the target code** in full, plus what it calls where a decision is made, and the file of **texts shown** to the end user (they go into `shown`, word for word).
2. **Draft**: entry condition (`when` + `pace`, its text starting with *when*: "When…", "Every night…"), yes/no questions in code order, actions, stops read by the user, hand-offs to another section (`next`); the non-obvious words. Then **tighten**: several blocks saying one thing become one; a list of cases goes into a `definition` with `values`.
3. **Write** `rulesketch/<section>.yaml` following the writing guide, with `status: in_code` on the section. When refreshing, keep every existing id for the same idea; a retired id is never reused. A point the code does not settle (two readings, dubious behaviour): an agent comment, never "to be decided" in the text.
   **A design document the owner pointed to** counts as their word, as in rulesketch-design: what it states clearly as decided is not asked again. Where the code already does it, `in_code`. Where the code differs, write the code as it is (`in_code`) and ask only about the gap, quoting the document: `awaits: choice`, with the document's rule as the recommended option and the code's behaviour as the `keep: true` option. What the document leaves open stays an ordinary question. Never infer a decision from a document the owner did not point to.
4. **`code` links**: `{ file, symbol, lines }`; the symbol is authoritative (`Class.Name` if the name exists twice). One section link for the main function; a block link only when a precise value lives elsewhere.
5. **Hunt** (writing guide, "Before you hand over": seven checks; each hit becomes an agent comment on its block), then `pnpm --dir <rs> check <project>` until **zero diagnostics on your section**, warnings included.
6. `pnpm --dir <rs> drift <project> [--root <code>] --section <section> --update`: every link `up_to_date`.
7. **Reply**, in short sentences: path and address `#/<section>`; "**Inferred, to confirm**"; "**Left out**"; "**Notes for the developer**": every exact number, coefficient, edge case or code name kept out of the sketch, with its id and `file:symbol`; the "Hunted" line.

## Rules

- Do not modify the code. Do not modify another section without saying so.
