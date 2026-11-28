// Installs the rulesketch skills for Claude Code by linking each folder of skills/ into a skills directory.
// Usage: pnpm skills:install [--dir <skills directory>]   (default: ~/.claude/skills)
// Links, not copies: the skills follow updates of this folder. An existing entry with the same name is left alone.
import { existsSync, lstatSync, mkdirSync, readdirSync, readlinkSync, symlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const i = args.indexOf("--dir");
const target = resolve(i >= 0 && args[i + 1] ? args[i + 1] : join(homedir(), ".claude", "skills"));
const source = resolve(import.meta.dirname, "..", "skills");

mkdirSync(target, { recursive: true });
let problems = 0;
for (const name of readdirSync(source)) {
  const from = join(source, name);
  if (!existsSync(join(from, "SKILL.md"))) continue;
  const to = join(target, name);
  let current: string | undefined;
  try {
    current = lstatSync(to).isSymbolicLink() ? resolve(target, readlinkSync(to)) : "(not a link)";
  } catch {
    current = undefined;
  }
  if (current === undefined) {
    symlinkSync(from, to, "dir");
    console.log(`linked   ${name}`);
  } else if (current === from) {
    console.log(`ok       ${name}`);
  } else {
    problems++;
    console.log(`skipped  ${name}: ${to} already exists (${current}); remove it and rerun to replace it`);
  }
}
console.log(`Skills directory: ${target}`);
process.exit(problems ? 1 : 0);
