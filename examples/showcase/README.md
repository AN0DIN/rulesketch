# Showcase: every feature in one small sketch

A technical demo, not a model sketch: it uses every feature of the format once, so you can see what the tool can draw. Two projects in one folder (the home page lists both):

```bash
pnpm dev examples/showcase
```

| Where | What it shows |
|---|---|
| Home | Two projects (`bikes`, `shop`), with the count of agent questions waiting. |
| Map of *Bike rental* | Key numbers (`memo`), a two-way link (`double`), a planned section (X), an agent question on a section card, a free owner comment. |
| R · Rent a bike | Every block type; the three states drawn as outlines (plain `in_code`, dashed `provisional`, green ✓ `decided`); a choice whose options rewrite the rule; a question pinned on an arrow; definitions with `values` (deposit, kinds of bike with a price question); a `trigger` and code links (in "Copy for the agent"); section `sync`. Click a block for its small window. |
| B · Bring it back | A loop back to the start; a `next` to a block of another section (N.2), labelled with its text; an agent note that awaits nothing; an answered choice not yet applied ("written soon", history in the small window); a definition that `reuses` another. |
| N · Night check | The other two paces: `scheduled` and `continuous`. |
| Warnings | Left on purpose and visible with `pnpm check examples/showcase` (the page shows errors only): a block that is too long, sections without code links, a settled choice whose block was not rewritten. |

`bikes/code/rental.ts` is the tiny code the links point to. Clicking options or writing comments edits these files: `git checkout examples/showcase` restores them.
