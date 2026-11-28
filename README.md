# rulesketch

**See and decide the tricky rules of a system, with an AI agent that writes the code.**

rulesketch turns the delicate business rules of a product (who goes first, what happens when stock runs out, when a dish leaves the kitchen) into a canvas you can read at a glance. You comment on it like on a Figma file, and you answer the agent's questions by clicking an option. The rule is then rewritten for you. The agent keeps the canvas and the code in step.

![The map of the kitchen example](docs/images/map.png)

## Who it is for

The **owner** is the person who decides how the product should behave but does not read code: a founder, a product designer, a domain expert. The **agent** is an AI coding assistant (built for Claude Code; any agent that can run commands and edit YAML can follow the skills).

## The problem it solves

When rules depend on each other, neither a long text nor the code works well for the owner:

- a long specification hides contradictions, loops and missing cases between paragraphs;
- the code is unreadable for them, and too detailed anyway;
- the agent's questions get lost in the chat, and its answers stay there instead of reaching the rules.

rulesketch keeps only **what the user of the product will notice and the choices still open**, drawn as small flowcharts, with the agent's questions pinned exactly where they apply.

![A section with an agent question](docs/images/section.png)

## How it fits in your work: like a Figma file for rules

1. **Design**: while you rethink a system, the agent draws the sketch from your conversation (`rulesketch-design`), or from the existing code (`rulesketch-from-code`).
2. **Decide**: you read it in the browser, comment anywhere, and answer the agent's multiple-choice questions. Choosing an option rewrites the rule and marks it *decided*; the agent turns your free-text answers into rules (`rulesketch-answers`). A rule's outline tells you its state at a glance: plain when it is already in the product, dashed orange when the agent chose it, green when you decided it. Clicking a rule opens a small window with its history and what else it touches.
3. **Hunt**: before handing over, the agent runs seven checks (loops without a bound, the same number written twice, a missing answer…) and turns every hit into a question pinned on the rule.
4. **Code**: once a version is validated, the agent extracts the list of rules to implement, asks only about what it would otherwise have to guess, then codes them (`rulesketch-to-code`).
5. **Catch up**: the code moves faster than the sketch. `pnpm drift` shows which linked code changed or disappeared, and the agent brings the sketch back in line, asking you only when the meaning of a rule changed (`rulesketch-sync`).
6. **Reuse**: start a new sketch for the next topic in another folder; the tool, the format and the skills stay the same.

![Answering a choice rewrites the rule](docs/images/choice.png)

## Install and run

Requires Node.js 24 and pnpm.

```bash
git clone https://github.com/AN0DIN/rulesketch.git
cd rulesketch
pnpm install
pnpm dev examples/kitchen
```

This opens `http://127.0.0.1:5178`. Point `pnpm dev` at any folder that contains `rulesketch/module.yaml`, or at a folder holding several such projects. Ctrl+C to stop.

Other commands:

- `pnpm check <project> [--json]`: the single check (YAML, format, writing conventions) also used by the server and the page. Each diagnostic gives a code, severity, `file:line`, id, message and hint. Exit 0 valid, 1 errors, 2 misuse.
- `pnpm drift <project> [--root <code>] [--json] [--update] [--accept <ids>]`: compares the sketch's code links with the code. Modifies nothing unless asked.
- `pnpm test`, `pnpm typecheck`.

## Agent skills

Five skills in [`skills/`](skills), plus a shared [writing guide](docs/writing-guide.md):

| Skill | What it does |
|---|---|
| `rulesketch-design` | Designs a new sketch from a conversation, or for a new topic. |
| `rulesketch-from-code` | Writes or refreshes a section from existing code. |
| `rulesketch-answers` | Turns the owner's answers and comments into written rules. |
| `rulesketch-sync` | Catches the sketch up with the code after the code moved ahead. |
| `rulesketch-to-code` | Lists the rules to code, asks what it would have to guess, then codes them. |

Install them for Claude Code (links into `~/.claude/skills/`, so they follow updates of this folder):

```bash
pnpm skills:install
```

## What a sketch is made of

A project keeps its sketch in `rulesketch/`: a `module.yaml` (sections, map, key numbers) and one YAML file per section. A section is a small flowchart of blocks: `when` (what starts it), `question` (yes/no or a few answers), `action`, `stop` (with the text the user reads), `next` (hand-off to another section) and `definition` (a word that needs explaining, with its values). A list the owner decides (prices, replacement pairs) goes into a definition's values; the rest stays in the code. Comments live in the same files, next to what they are about.

Layout is computed, never stored in the YAML. Writing from the page changes only the targeted part of a file and keeps comments, key order and formatting.

Full reference: [docs/format.md](docs/format.md). Example: [examples/kitchen](examples/kitchen/rulesketch). Every feature at once: [examples/showcase](examples/showcase) (`pnpm dev examples/showcase`).

## Security

The server listens on 127.0.0.1 only, rejects requests whose Host or Origin is not local, reads only the opened sketch folders, and writes only through `POST /api/write` with a per-session token, into section files declared in `module.yaml`, atomically.

## License

[MIT](LICENSE)
