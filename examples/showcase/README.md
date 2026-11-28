# Showcase: every feature in one small sketch

A technical demo, not a model sketch: it uses every feature of the format once, so you can see what the tool can draw. Two projects, read together so that one can cite the other:

```bash
pnpm dev examples/showcase
```

| Where | What it shows |
|---|---|
| Home | Two projects (`bikes`, `shop`), with the count of agent questions waiting. |
| Map of *Bike rental* | Key numbers (`memo`), a two-way link (`double`), a planned section (X), an agent question on a section card, a free owner comment. |
| R · Rent a bike | Every block type; the three statuses (`decided`, `provisional`, `in_code`); a choice whose options rewrite the rule; a question pinned on an arrow; a definition with `values`; a `trigger`; code links; section `sync`. |
| B · Bring it back | A loop back to the start; a `next` to a block of another section (N.2); a citation of another project's table (`shop:P.helmet`); an agent note that awaits nothing; a resolved choice (tick "resolved" to see it); a definition that `reuses` another. |
| N · Night check | The other two paces: `scheduled` and `continuous`. |
| F · Fleet | A table page: rows cited by blocks, a question on a row, an owner comment on the page. |
| Warning banner | Left on purpose: a block that is too long, sections without code links, a settled choice whose block was not rewritten. |

`bikes/code/rental.ts` is the tiny code the links point to. Clicking options or writing comments edits these files: `git checkout examples/showcase` restores them.
