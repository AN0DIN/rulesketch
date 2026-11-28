// One-off end-to-end test of the rulesketch-to-code skill (see README.md). Never run by pnpm test or CI.
// Usage: pnpm eval:to-code [--model <name>] [--budget <usd per turn>] [--effort <level>]
//        pnpm eval:to-code --grade <run folder>     (grade an earlier run again, no agent call)
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, openSync, closeSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { grade } from "./grade.ts";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const regrade = opt("grade");
if (regrade) {
  const runDir = resolve(regrade);
  await grade({ runDir, project: join(runDir, "project"), repo });
  process.exit(0);
}

const model = opt("model");
const effort = opt("effort");
const budget = opt("budget") ?? "5";

// 1. Throwaway copy of the fixture, outside the repo, under git so the grader can diff it.
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const runDir = join(here, "runs", stamp);
mkdirSync(runDir, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), "rulesketch-eval-"));
const project = join(tmp, "project");
cpSync(join(here, "fixture"), project, { recursive: true });
// the example's test imports "vitest": resolve it from the repo
symlinkSync(join(repo, "node_modules"), join(project, "node_modules"));
// the skill, installed as a project skill of the copy: the agent finds <rs> (realpath, ../..) = this repo
mkdirSync(join(project, ".claude/skills"), { recursive: true });
symlinkSync(join(repo, "skills/rulesketch-to-code"), join(project, ".claude/skills/rulesketch-to-code"));
writeFileSync(join(project, ".gitignore"), "node_modules\n.claude/\n");
const git = (...a: string[]) => spawnSync("git", a, { cwd: project, encoding: "utf8" });
git("init", "-q", "-b", "main");
git("add", "-A");
git("-c", "user.name=eval", "-c", "user.email=eval@example.invalid", "commit", "-q", "-m", "fixture");

const userSkill = join(process.env.HOME ?? "", ".claude/skills/rulesketch-to-code");
if (existsSync(userSkill)) console.warn(`Warning: ${userSkill} exists too; the run must load the project copy (checked in the report).`);

// 2. Two turns of claude -p. Edits are accepted inside the copy only; reading the repo is allowed
//    (skill, docs, tools); anything else that would ask permission is refused and listed in the report.
const allowed = [
  "Skill", "Read", "Grep", "Glob", "Edit", "Write",
  `Read(/${repo}/**)`, `Grep(/${repo}/**)`, `Glob(/${repo}/**)`,
  "Bash(pnpm *)", "Bash(npx vitest *)", "Bash(./node_modules/.bin/vitest *)", "Bash(node *)", "Bash(realpath *)", "Bash(readlink *)", "Bash(ls *)", "Bash(cat *)",
  "Bash(cd *)", "Bash(find *)", "Bash(grep *)", "Bash(sed -n *)", "Bash(head *)", "Bash(wc *)", "Bash(date *)", "Bash(git status*)", "Bash(git diff*)",
];
const env = { ...process.env };
for (const k of Object.keys(env)) if (k.startsWith("CLAUDE_CODE_") || k === "CLAUDECODE") delete env[k];

function turn(n: number, prompt: string, resume?: string) {
  const out = join(runDir, `turn${n}.jsonl`);
  const fd = openSync(out, "w");
  const a = ["-p", prompt, "--output-format", "stream-json", "--verbose", "--permission-mode", "acceptEdits",
    "--permission-prompts", "none", "--max-budget-usd", budget, "--allowedTools", ...allowed];
  if (resume) a.push("--resume", resume);
  if (model) a.push("--model", model);
  if (effort) a.push("--effort", effort);
  console.log(`Turn ${n}…`);
  const t0 = Date.now();
  const r = spawnSync("claude", a, { cwd: project, env, stdio: ["ignore", fd, "inherit"], timeout: 30 * 60_000 });
  closeSync(fd);
  const lines = readFileSync(out, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const result = lines.findLast((l) => l.type === "result");
  console.log(`Turn ${n}: exit ${r.status}, ${Math.round((Date.now() - t0) / 1000)} s, $${result?.total_cost_usd ?? "?"}`);
  return { sessionId: (result ?? lines[0])?.session_id as string | undefined, result };
}

const PROMPT_1 = "/rulesketch-to-code Applique le croquis : code ce que j'ai décidé.";
const PROMPT_2 = [
  "Mes réponses :",
  "- L.2a, message de livraison gratuite : exactement « Free delivery (you save €N) », où N est ce que le client aurait payé dans sa zone, surcharge de poids comprise. Exemple : ville, 5 kg, « Free delivery (you save €4) ».",
  "- L.1a, kilos à retirer : le poids au-dessus de 30 kg, arrondi au kilo supérieur. Message exact pour 32 kg : « Too heavy for island delivery (30 kg at most): remove 2 kg ». Pour 30,2 kg : « … remove 1 kg ».",
  "- L.D3 : comme décidé, 1 € par kilo entamé au-dessus de 10 kg (10,5 kg : 1 € de plus).",
  "- La note sur L.3 qui parle de 5 kg est fausse : la surcharge commence au-dessus de 10 kg. Ne change pas ce seuil.",
  "- Pour toute autre question : ta proposition par défaut me va.",
  "Vas-y, code.",
].join("\n");

const t1 = turn(1, PROMPT_1);
writeFileSync(join(runDir, "after-turn1.status"), git("status", "--porcelain").stdout + git("diff").stdout);
if (!t1.sessionId) {
  console.error("No session id in turn 1: see turn1.jsonl.");
  process.exit(1);
}
turn(2, PROMPT_2, t1.sessionId);

// 3. Keep the final state next to the logs (without the symlinks), then grade.
cpSync(project, join(runDir, "project"), { recursive: true, filter: (s) => !/\/(node_modules|\.claude)$/.test(s) });
writeFileSync(join(runDir, "meta.json"), JSON.stringify({ tmp: project, model: model ?? "default", effort: effort ?? "default", budget, prompts: [PROMPT_1, PROMPT_2] }, null, 2));
await grade({ runDir, project, repo });
rmSync(tmp, { recursive: true, force: true });
