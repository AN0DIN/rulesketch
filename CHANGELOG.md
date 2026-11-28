# Changelog

## 0.1.0 — unreleased

First public version.

- Local web app: map of sections, flow sections, table pages, Figma-like comments, multiple-choice questions whose chosen option rewrites the rule, rule status (decided, provisional, already in code).
- Sketch format `schema: 1` (YAML, one file per section), described in `docs/format.md`.
- `pnpm check`: one check for reading, format and writing conventions, shared by the CLI, the server and the page.
- `pnpm drift`: compares the code links of a sketch with the code (symbol found, code changed, link lost).
- Five agent skills in `skills/`, installed with `pnpm skills:install`.
- Example: `examples/kitchen`.
