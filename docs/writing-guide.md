# Writing guide for agents

Every rulesketch skill follows this guide. The reader is the **owner**: the person who decides how the product behaves and does not read code. A sketch exists so they can **see** a delicate system at a glance and **decide** what is still open.

## Level of detail: what the user sees, and the choices to make

- Describe what happens, in the words of the domain, as a person using the product would notice it. Never describe the code.
- Keep a rule only if the owner could want it different. Steps that are identical whatever the answer (three answers leading to the same block) are one block, or a `definition` with `values`.
- Numbers, coefficients, edge cases and code names belong to the developer, not to the sketch: put them in your reply under "Notes for the developer", with the block id and `file:symbol`. Nothing is lost; it just is not on the canvas.

## Blocks

- **Flow block: 18 words at most** (`text` + `shown`), usually five to twelve.
- **Each block reads as what it is, without the legend.** A `when` block says *when* in its first words: "When the waiter enters a table's order.", "Every night at 2:00, …", "As long as a bike is docked, …" (in French: "Quand…", "Chaque nuit…", "Tant que…"). A `question` ends with "?". An `action` says what happens, in the present.
- **No code name in `text`** (function, variable, call chain). It goes in `trigger` (on a `when` block) or in `code`.
- **Definition: 30 words at most**, excluding `values`. Numbers go into `values` (`name`, `value`, `effect`); `effect` says what the user will notice, not the coefficient.
- **One definition per idea in the module.** If another section already defines it, use `reuses: <id>`. Do not retell another section: point to it with a `next` block.
- **Link inside a section = a `to` arrow**, never a sentence naming an id. A `next` block only targets another section. Every `when` block has a `pace`.
- **At most 20 flow blocks** per section (30 blocks in all). Beyond that, split: the first part keeps the id, the next one takes `<id>2`, declared in `module.yaml`.
- **A list goes into a definition's `values`, next to the rule that uses it**, only if the owner could want a value different or the user notices the difference (prices, rates, replacement pairs). Everything else (ingredients, battery range, settings) stays in the code: the sketch is not a configuration file.

Bad: `text: "Scores each candidate: base score times mood, halved if it was the last pastime, times a random factor (0.75 to 1.25)."`
Good: `text: "They pick according to mood, tiredness and wish to talk."`, plus a definition whose `values` say `effect: "avoids doing the same thing twice"`.

## Comments for the owner

Each agent comment says **what is expected of the owner** and is understood **on its own**, without reading the block.

```yaml
- author: agent
  awaits: choice           # choice | information | opinion | nothing
  date: "YYYY-MM-DD"
  observed: "At 12:40, table 2 and table 9 order in the same minute. Table 9 goes first, although table 2 sat down earlier."
  problem: "The table seated first is served later."
  question: "Two orders in the same minute: which one goes first?"
  options:                 # only for awaits: choice
    - key: A
      text: "The table seated first."
      recommended: true
      rule: "The table seated first goes first; the other follows."   # new block text if A is chosen
    - { key: B, text: "The one with fewer dishes.", keep: true }   # leaves things as they are
```

- **Pick `awaits` honestly**:
  - `choice`: two or three defensible ways. Options A, B (, C), exactly one `keep: true` (the option that leaves things as they are: its `text` says what stays, in the sketch's language, with no "Leave as is" prefix; the tool adds the label), exactly one `recommended: true`. On a block, give every option except the `keep` one its `rule`: the exact new block text (same limits as `text`). When the owner answers, the tool rewrites the block and marks it `status: decided`.
  - `information`: a design intent is missing ("where should the iron come from?"); no options.
  - `opinion`: an obvious mistake with one reasonable fix. The question is "I suggest … . OK?".
  - `nothing`: a heads-up, no answer expected.
- **`observed`**: what the product does today, in one or two concrete sentences, with a lived example (a name, a time, a place).
- **`problem`**: why it is a problem, in one sentence.
- **`question`**: a real question ending with "?", answerable in a few words.
- Plain language, short sentences (observed and problem 35 words, question 25, option 20 at most), **no technical name**.
- Never rewrite an owner's reply. If they did not understand, rewrite the comment and add a reply `author: agent` saying so.
- `pnpm check` verifies everything it can (`COMMENT_*` codes): aim for zero warnings on your comments.

## Status of a rule

Each rule carries a `status` (on the block, or by default on the section header or in `module.yaml`):
`in_code` (you read it in the code), `provisional` (you chose it, without the owner's agreement), `decided` (the owner settled it). Never set `decided` without an owner's reply.

When a decision contradicts other blocks (same module, or a definition reused elsewhere): align them, mark them `provisional`, and put an `awaits: opinion` comment on each that quotes the decision ("You decided in P.1a that …; I aligned this rule. OK?").

## Before you hand over: hunt

The owner reads rules; finding the contradictions between them is your job, not theirs. Before ending any skill that wrote or changed the sketch, run these seven checks on the sections you touched and on what they lead to. Each hit becomes an agent comment on the block where it shows (usually `awaits: choice`), never a note in your reply only.

1. **Same thing, two places**: a number or word written in the memo, in `values`, in a text and in the code. Do they agree?
2. **Every loop**: what stops it, and what bounds it (three full stations in a row, two sold-out twins)?
3. **Every question**: is every answer drawn, including "neither" and "both"?
4. **Every action**: what if it fails (payment refused, nothing free, the user leaves)?
5. **Two rules at the same moment**: which one wins?
6. **Every decision**: which other blocks does it contradict, including where a definition is reused?
7. **One word, two meanings**: the same term used in two sections with different meanings.

`pnpm check` catches two of them mechanically (`REUSE_OTHER_WORD`, `MEMO_DISAGREES`); the rest is reading. End your reply with one line: "Hunted: 7 checks, N questions added" (and where).

The owner's page shows only errors. Warnings (`pnpm check`) are for you: fix them, or turn them into questions when only the owner can decide.

## Always

- Do not invent: a rule nobody stated and the code does not show stays out; a doubt goes into the "to confirm" list of your reply.
- Do not touch existing `comments` (text, position `at`, replies) except as a skill says.
- Run `pnpm --dir <rs> check <project>` until there is no diagnostic on what you wrote. Say "check is green" only after running it.
