# Sketch format (schema 1)

A project keeps its sketch in a folder named `rulesketch/`:

```
my-project/
  rulesketch/
    module.yaml        # the module: sections, map, key numbers
    C.yaml             # one file per written section
    C.layout.json      # optional manual nudges of block positions
    map.layout.json    # optional manual nudges of the map
```

The schema lives in [`src/format/schema.ts`](../src/format/schema.ts); the writing conventions in [`src/format/convention.ts`](../src/format/convention.ts); every diagnostic code with its severity and hint in [`src/format/diagnostics.ts`](../src/format/diagnostics.ts). `pnpm check <project>` runs them all. Changes to the format are listed in [CHANGELOG.md](../CHANGELOG.md).

## module.yaml

```yaml
schema: 1
module: Kitchen
summary: "How an order travels through the kitchen."      # optional, one sentence
status: provisional                                        # optional default status of every rule
sample: true                                               # optional: hidden when a folder of several projects is opened
sections:
  - { id: C, title: "Take an order", state: written, summary: "The waiter enters the order." }
  - { id: X, title: "Later", state: planned }
memo:                                                      # optional key numbers, shown on the map
  - { name: "Service", value: "12:00 – 14:30" }
map:
  links:
    - { from: C, to: R, text: "order taken" }
    - { from: G, to: A, text: "full", double: true }       # double: arrow both ways
comments: []                                               # comments on the map (see Comments)
```

- `state`: `written` or `planned`. `file`: defaults to `<id>.yaml`. (`kind: table` was removed in 0.2.0: a list the owner decides goes into a definition's `values`.)
- `memo` and the definitions must agree: `pnpm check` warns (`MEMO_DISAGREES`) when a key number differs from a definition's value or term with the same name.
- `summary` of a section: 15 words at most.

## Flow section (`<id>.yaml`)

```yaml
section:
  id: C
  title: "Take an order"
  status: in_code                          # optional default status of the section's rules
  sync: { status: up_to_date, checked_on: "2026-11-28" }   # optional, set by agents
  code: [ { file: "src/orders.ts", symbol: takeOrder } ]
  comments: []                             # free comments placed in the section (anchor: near)
blocks:
  - id: C.0
    type: when
    pace: event
    text: "When the waiter enters a table's order."
    to: [ { block: C.1 } ]
  - id: C.1
    type: question
    text: "Is it service time?"
    to: [ { block: C.1a, answer: "no" }, { block: C.2, answer: "yes" } ]
  - id: C.1a
    type: stop
    shown: "Kitchen closed"
```

### Block fields

| Field | Used on | Meaning |
|---|---|---|
| `id` | all | Stable id, prefixed with the section id (`C.2a`). Never reused once retired. |
| `type` | all | `when`, `question`, `action`, `stop`, `next`, `definition`. |
| `text` | all | The rule in plain words, 18 words at most on flow blocks. |
| `shown` | `stop`, others | Text the end user reads on screen, without quotes (the tool adds them). |
| `to` | flow blocks | Arrows: `{ block, answer? }`. The last arrow continues downwards, the others go right. |
| `pace` | `when` | `continuous`, `event`, `scheduled` or `entry` (entered from another section). Required. |
| `trigger` | `when` | Technical path that triggers it, for code readers. Not drawn; included in "Copy for the agent". |
| `target` | `next` | Another section (`R`) or a block of another section (`R.3`). |
| `defines`, `term` | `definition` | The block that uses the word, and the word. 30 words at most. |
| `values` | `definition` | Small table: `{ name, value, effect? }`; `effect` is what the user notices. All rows are drawn. |
| `reuses` | `definition` | Id of a definition written in another section, shown as is. Its own `term` (if any) must be the same word, and it writes no `text` or `values` (`REUSE_OTHER_WORD`). |
| `code` | any | Links to code: `{ file, symbol?, lines?, fingerprint?, note? }`. The symbol is authoritative. |
| `status` | any | `decided` (by the owner), `provisional` (chosen by the agent), `in_code` (the code already does it). Inherited from the section, then the module. Drawn as the block's outline: plain for `in_code`, dashed orange for `provisional`, green with ✓ for `decided`; dotted green "written soon" while an answered choice has not been applied (`DECISION_NOT_APPLIED`; applied means `decided`, or `in_code` with the comment resolved once it is coded). |
| `comments` | any | See below. |

## Comments

One mechanism for everything: a pin and its thread. It can sit on a block, an arrow, a section (free comment, with `near`), or the map (`on` a section, or free with `near`).

Owner comment:

```yaml
- { text: "Shouldn't the table finish its order first?", author: owner, date: "2026-11-28", at: { dx: 199, dy: 92 } }
```

Agent comment (rules for writing them: [writing-guide.md](writing-guide.md)):

```yaml
- author: agent
  awaits: choice                 # choice | information | opinion | nothing
  date: "2026-11-28"
  observed: "What the product does today, with a lived example."
  problem: "Why it is a problem."
  question: "The question, answerable in a few words?"
  options:                       # choice only: 2 or 3, exactly one keep, exactly one recommended
    - { key: A, text: "…", recommended: true, rule: "New block text if A is chosen." }
    - { key: B, text: "What stays as it is today.", keep: true }
  replies:
    - { text: "A — …", author: owner, date: "2026-11-28" }
  resolved: true
```

- `at: { dx, dy }`: pin position in canvas pixels from the top-left corner of the anchor. `arrow: <id>`: the pin sits on the arrow from this block to that id.
- `keep: true` marks the option that leaves things as they are. Its `text` says what stays, in the sketch's language; the page labels it "Leave as is". It has no `rule`. The field, not the words, says which option it is, so a sketch can be written in any language.
- Clicking an option answers at once: the reply "A — option text" is written, and the block gets `status: decided` (its text replaced by the option's `rule`, if any). Once an option is chosen, the others are locked; the text box below the options takes any other answer, in the owner's own words.
- Editing a block's text from the page also sets `status: decided` and adds a resolved owner comment "Rewrote the rule. Before, …", so the edit shows in the block's history and agents can align the rest.
- A resolved comment disappears from the canvas but stays in the file with its replies, so agents can read the decision.
- Writing from the page (`POST /api/write`) only touches the targeted `comments` list or field; everything else in the file is kept as is.

## Layout

Positions are computed, never stored in the YAML. Optional nudges go in `<section>.layout.json` or `map.layout.json`: `{ "C.2": { "x": 0, "y": 0 } }`. Arrow routing guarantees, checked by the tests on the map and every section: two arrows to different targets share no segment, no arrow crosses a block, and each label sits on its own arrow near the target.

## Addresses in the page

`#/` map · `#/C` section · `#/C/C.2` block selected (its small window open) · `?comment=<key>` comment thread open. With several projects, prefix with the project folder name: `#/kitchen/C/C.2`. Options: `?errors` (list of errors expanded), `?all` (whole section on screen), `?legend`.
