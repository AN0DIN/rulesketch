---
name: rulesketch-design
description: Designs a new rulesketch sketch (folder rulesketch/ with module.yaml) from a conversation, before or without code, so a non-coder owner can see a system being rethought and settle its open choices. Use when asked "make a sketch of what we discussed", "lay out these rules so I can decide", "start a new sketch for X", or to reuse rulesketch on a new topic. Not for describing existing code (use rulesketch-from-code).
---

# Design a sketch from a conversation

The sketch is the shared drawing of a system being designed, like a Figma file for rules. It shows what the user will experience and what is still open. Once the owner validates a version, it gets coded (rulesketch-to-code); after that the code moves faster and the sketch is caught up with rulesketch-sync.

## When not to use

- The rules already exist in code: use rulesketch-from-code.
- Fewer than three rules that depend on each other and no tricky word: a few sentences in the chat are enough. Say so and create nothing.

## Before you start

`<rs>` = the rulesketch folder: two levels above the real path of this file (`realpath` of this SKILL.md, then `../..`); ask if not found. `<project>` = the folder that contains `rulesketch/module.yaml`. `<code>` = the code root, if it is not `<project>`. Use absolute paths. Read `<rs>/docs/writing-guide.md` before writing anything in a sketch, and `<rs>/docs/format.md` for the fields.

## Steps

1. **Gather** from the conversation (and files the owner pointed to): the moments that start something (`when`, its text starting with *when*: "When…", "Every night…"), the yes/no questions in order, what happens (`action`), what stops and what the user then reads (`stop` + `shown`), hand-offs to another part (`next`), and the words that need a definition.
2. **Separate** what the owner said from what you would add. What they said becomes blocks with `status: decided` only if they stated it clearly; everything you fill in yourself is `provisional`. Each real open point becomes an agent comment (`awaits: choice` with options, or `information`), never "to be decided" in the text.
3. **Cut into sections**: one section per moment or actor that can be read alone (20 flow blocks at most). The sketch covers the topic the owner has to decide, even when the code will span several modules: never split one decision across two sketches. A list the owner decides (prices, pairs) goes into a definition's `values`; other lists stay out.
4. **Write** `<project>/rulesketch/module.yaml` (module, one-sentence `summary` per section, `map.links` between sections, a short `memo` of key numbers) and one `<id>.yaml` per section, following the writing guide. New topic: a new `<project>` folder; never reuse ids from another sketch.
5. **Hunt** (writing guide, "Before you hand over": seven checks; each hit becomes an agent comment on its block), then `pnpm --dir <rs> check <project>` until zero diagnostics (warnings included, except `SECTION_WITHOUT_CODE` while there is no code).
6. **Show it**: start `pnpm --dir <rs> dev <project>` in the background and give the owner the address `http://127.0.0.1:5178/#/`.
7. **Reply** briefly: what the sketch covers, the questions waiting for the owner (id + question), "Assumed, to confirm" (what you filled in), "Left out", and the "Hunted" line.
