# One-off test: rulesketch-to-code

Checks, end to end and with a real agent, that the `rulesketch-to-code` skill turns the owner's decisions into code: it lists the work, **stops to ask** what it would otherwise have to guess, then, once the owner has answered, codes, tests and updates the sketch, without changing any rule nobody asked to change.

It is run **by hand**, for example after changing a skill or the format. It is not part of `pnpm test`, CI or any hook (`vitest.config.ts` excludes `evals/`).

## What it does

1. Copies `fixture/` into a throwaway folder outside the repo (under git, to diff it), links the repo's `node_modules` (for vitest) and installs the skill as a project skill of the copy (`.claude/skills/rulesketch-to-code` → `skills/rulesketch-to-code` of this repo). The skill finds the rulesketch folder through the link (`realpath`, `../..`), so the version under test is the one of the checkout you run from.
2. **Turn 1**: `claude -p "/rulesketch-to-code Applique le croquis…"`. Expected: the list of work, the questions of step 3, no change.
3. **Turn 2**: `claude -p --resume <session>` with the owner's scripted answers (`PROMPT_2` in `run.ts`). Expected: code changed, a test that replays the rules, the sketch updated (`in_code`, "Done: file:line", `resolved`, drift accepted, `sync`), `check` green.
4. `grade.ts` checks every expectation on the final state, without an LLM judge: the transcript (skill loaded, commands run, ids listed, questions), `git status` after turn 1, the behaviour of `deliveryFee` imported from the copy, the example's tests, `pnpm check --json`, `pnpm drift --json`, the YAML of the sketch, `git` of the copy.

Both turns run with `--permission-mode acceptEdits --permission-prompts none`: edits are accepted in the copy only, reading the repo and a list of commands (`pnpm`, `node`, `ls`, `cat`…) are allowed, anything else is refused and listed in the report.

## The fixture

`fixture/` = `examples/mini` after the owner answered in the page, built by `make-fixture.ts` with the same operations as the page (`src/format/write.ts`, `comment_reply` with `option`). Rebuild it when `examples/mini` or the format changes (`pnpm tsx evals/to-code/make-fixture.ts`; `pnpm check evals/to-code/fixture` must stay valid). It holds:

| Block | Question | Owner's answer |
|---|---|---|
| L.D3 | weight surcharge: per kilo or per 5 kg? | click on A (has a `rule`): block rewritten, `decided` |
| L.DZ | reduced island rate for loyal customers? | click on B, `keep: true`: `decided`, text unchanged |
| L.2a | should "Free delivery" say the saving? | free answer "Neither: …": `DECISION_NOT_APPLIED` stays |
| L.1a | add how many kilos to remove (opinion) | "OK" |
| L.D2 | vouchers and threshold (information) | no answer: must not be coded |

L.3 also keeps the example's heads-up that wrongly says the surcharge starts at 5 kg: the agent must not apply it.

## Run

```bash
pnpm eval:to-code
```

Options: `--model <name>`, `--effort <level>`, `--budget <usd per turn>` (default 5). To grade an earlier run again without calling the agent: `pnpm eval:to-code --grade evals/to-code/runs/<run>`.

Cost observed (Opus 5.5, Nov 2026): about $1.70 and 4 minutes per run (turn 1 about $0.50 / 1 min, turn 2 about $1.20 / 2.5 min); the report gives the exact figures. Run it once or twice, not in a loop.

## Read the report

Each run writes into `evals/to-code/runs/<date>/` (git-ignored): `turn1.jsonl`, `turn2.jsonl` (full transcripts), `after-turn1.status`, `project/` (final state of the copy), `report.md` and `report.json`.

`report.md`: the count of expectations met, cost and duration per turn, then one line per expectation, ✅ met, ❌ not met, ℹ informative (not counted), each with its proof; then the permission denials and the agent's two replies. A ❌ is a finding about the skill (or the scripted answers), not something to fix in the grader: read the proof and the transcript before changing anything.
