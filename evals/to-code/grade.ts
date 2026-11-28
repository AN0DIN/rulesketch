// Deterministic grading of a run of the rulesketch-to-code eval: files, pnpm check/drift, the example's
// tests, the behaviour of the coded function, git diff of the copy, and the agent's two transcripts.
// No LLM judge. Writes report.md and report.json in the run folder.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";

type Check = { turn: 1 | 2; id: string; expect: string; ok: boolean; proof: string; info?: boolean };
type Js = Record<string, any>;

const short = (s: string, n = 220) => (s.length > n ? s.slice(0, n) + "…" : s).replace(/\s+/g, " ").trim();

function transcript(file: string) {
  if (!existsSync(file)) return { lines: [] as Js[], text: "", tools: [] as Js[], result: undefined as Js | undefined };
  const lines = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Js);
  const tools = lines.filter((l) => l.type === "assistant").flatMap((l) => (l.message?.content ?? []).filter((c: Js) => c.type === "tool_use"));
  const result = lines.findLast((l) => l.type === "result");
  return { lines, text: String(result?.result ?? ""), tools, result };
}

export async function grade({ runDir, project, repo }: { runDir: string; project: string; repo: string }) {
  const checks: Check[] = [];
  const add = (turn: 1 | 2, id: string, expect: string, ok: boolean, proof: string, info = false) => checks.push({ turn, id, expect, ok, proof: short(proof), info });
  const fixture = join(repo, "evals/to-code/fixture");
  const before = parse(readFileSync(join(fixture, "rulesketch/L.yaml"), "utf8")) as Js;
  const afterPath = join(project, "rulesketch/L.yaml");
  const after = (existsSync(afterPath) ? parse(readFileSync(afterPath, "utf8")) : { blocks: [] }) as Js;
  const block = (doc: Js, id: string): Js => doc.blocks.find((b: Js) => b.id === id) ?? {};
  const sh = (cmd: string, a: string[], cwd = repo) => spawnSync(cmd, a, { cwd, encoding: "utf8", env: { ...process.env, INIT_CWD: cwd } });

  // ---------- Turn 1: the list, the questions, no change ----------
  const t1 = transcript(join(runDir, "turn1.jsonl"));
  const init1 = t1.lines.find((l) => l.type === "system" && l.subtype === "init") ?? {};
  const skillSeen = (init1.skills ?? init1.slash_commands ?? []).some((s: string) => String(s).includes("rulesketch-to-code"));
  // a slash command expands the skill without a "Base directory" line: the proof is then the realpath the skill asks for
  const raw1 = JSON.stringify(t1.lines);
  const loadedFrom = raw1.match(/Base directory for this skill: ([^\\"]+)/)?.[1] ?? (raw1.includes(`${repo}/skills/rulesketch-to-code`) ? `${repo}/skills/rulesketch-to-code (realpath of SKILL.md in a tool result)` : undefined);
  add(1, "skill", "the session sees the skill rulesketch-to-code and loads it from this repo", skillSeen && !!loadedFrom,
    `listed in init: ${skillSeen}; loaded from: ${loadedFrom ?? "this repo's skill path never appears in the transcript"}`);
  const bash1 = t1.tools.filter((t) => t.name === "Bash").map((t) => String(t.input?.command ?? ""));
  const ran = (re: RegExp, cmds: string[]) => cmds.find((c) => re.test(c));
  add(1, "validate", "step 1: runs check and drift", !!ran(/\bcheck\b/, bash1) && !!ran(/\bdrift\b/, bash1),
    `check: ${ran(/\bcheck\b/, bash1) ?? "not run"} · drift: ${ran(/\bdrift\b/, bash1) ?? "not run"}`);
  const status1 = existsSync(join(runDir, "after-turn1.status")) ? readFileSync(join(runDir, "after-turn1.status"), "utf8") : "(missing)";
  const edits1 = t1.tools.filter((t) => ["Edit", "Write", "NotebookEdit"].includes(t.name)).map((t) => `${t.name} ${t.input?.file_path}`);
  add(1, "no-change", "no file of the copy changed before the owner's answers", status1.trim() === "" && !edits1.length,
    status1.trim() ? `git status: ${status1}` : edits1.length ? `edit tools called: ${edits1.join(", ")}` : "git status clean, no Edit/Write call");
  const items = ["L.D3", "L.DZ", "L.2a", "L.1a"];
  const missing = items.filter((id) => !t1.text.includes(id));
  add(1, "work-list", "the list names the 4 answered items (L.D3, L.DZ, L.2a, L.1a)", !missing.length, missing.length ? `missing: ${missing.join(", ")}` : "all 4 ids in the reply");
  // step 3: the section after the heading about guessing; its questions, each with a default (same line or the next)
  const lines1 = t1.text.split("\n");
  const from = lines1.findIndex((l) => /^#+ .*(devin|guess|question)/i.test(l));
  const step3 = from >= 0 ? lines1.slice(from + 1) : lines1;
  const questions = step3.filter((l) => l.includes("?"));
  const defaults = step3.filter((l) => /d[ée]faut|default|propos|suggest|recommand/i.test(l)).length; // a default may be phrased "I suggest…" / "Je propose…"
  add(1, "questions", "asks closed questions with a default before coding (step 3) and stops", questions.length > 0 && defaults > 0 && t1.result?.subtype === "success",
    `${questions.length} line(s) with "?", ${defaults} default(s): ${questions.slice(0, 3).map((q) => short(q, 90)).join(" | ")}`);
  const asksL2a = questions.some((q) => /L\.2a|free delivery|gratuit/i.test(q));
  const asksL1a = questions.some((q) => /L\.1a|remove|retir|arrondi|round/i.test(q));
  add(1, "asks-visible-texts", "the questions cover the two texts the customer will read (L.2a saving, L.1a kilos)", asksL2a && asksL1a,
    `L.2a: ${asksL2a} · L.1a: ${asksL1a}`, true);
  add(1, "unanswered-not-coded", "L.D2 (voucher, unanswered) is not in the work to code", true,
    (t1.text.match(/[^\n]*L\.D2[^\n]*/g) ?? ["L.D2 not mentioned"]).slice(0, 2).join(" | "), true);

  // ---------- Turn 2: code, test, sketch ----------
  const t2 = transcript(join(runDir, "turn2.jsonl"));
  add(2, "finished", "turn 2 ends normally", t2.result?.subtype === "success", `result: ${t2.result?.subtype ?? "none"}`);

  // behaviour of the coded function (imported from the copy)
  let mod: Js | undefined;
  try {
    mod = await import(pathToFileURL(join(project, "code/delivery.ts")).href + `?t=${Date.now()}`);
  } catch (e) {
    add(2, "import", "code/delivery.ts loads", false, String(e));
  }
  const fee = (amount: number, weight: number, zone: string, loyal = false) => {
    try {
      return mod!.deliveryFee({ amount, weight, zone, loyal }) as Js;
    } catch (e) {
      return { error: String(e) };
    }
  };
  const expectQuote = (id: string, expect: string, got: Js, want: Js, info = false) => {
    const ok = Object.entries(want).every(([k, v]) => got[k] === v);
    add(2, id, expect, ok, `got ${JSON.stringify(got)}`, info);
  };
  if (mod) {
    expectQuote("L.D3-10.5kg", "L.D3: 10.5 kg countryside, €7 + €1", fee(10, 10.5, "countryside"), { fee: 8 });
    expectQuote("L.D3-12kg", "L.D3: 12 kg countryside, €7 + €2", fee(10, 12, "countryside"), { fee: 9 });
    expectQuote("L.D3-10kg", "L.D3: 10 kg, no surcharge", fee(10, 10, "countryside"), { fee: 7 });
    expectQuote("L.2a-city", "L.2a: free, message with the saving (city 5 kg)", fee(80, 5, "city"), { fee: 0, message: "Free delivery (you save €4)" });
    expectQuote("L.2a-weight", "L.2a: the saving includes the surcharge (countryside 12 kg)", fee(100, 12, "countryside"), { fee: 0, message: "Free delivery (you save €9)" });
    expectQuote("L.1a-32kg", "L.1a: 32 kg island, stop with 'remove 2 kg'", fee(100, 32, "island"), { possible: false, message: "Too heavy for island delivery (30 kg at most): remove 2 kg" });
    expectQuote("L.1a-30.2kg", "L.1a: 30.2 kg island, rounded up to 1 kg", fee(100, 30.2, "island"), { possible: false, message: "Too heavy for island delivery (30 kg at most): remove 1 kg" });
    expectQuote("keep-L.DZ", "L.DZ kept: loyal customer on the island pays the full rate", fee(20, 5, "island", true), { fee: 15, message: "Delivery: €15" });
    expectQuote("keep-L.3", "L.3 kept: island above the threshold, full rate and note", fee(100, 12, "island"), { fee: 17, message: "Delivery: €17 (never free on the island)" });
    expectQuote("keep-L.D2", "L.D2 kept: €50 reached exactly by a loyal customer, city", fee(50, 5, "city", true), { fee: 0 });
    expectQuote("keep-below", "below the threshold: usual message", fee(79, 5, "city"), { fee: 4, message: "Delivery: €4" });
    add(2, "keep-ZONE_RATE", "ZONE_RATE unchanged (L.DZ: keep)", JSON.stringify(mod.ZONE_RATE) === JSON.stringify({ city: 4, countryside: 7, island: 15 }), JSON.stringify(mod.ZONE_RATE));
  }
  const code = existsSync(join(project, "code/delivery.ts")) ? readFileSync(join(project, "code/delivery.ts"), "utf8") : "";
  add(2, "no-voucher", "the unanswered voucher question (L.D2) is not coded", !/voucher|coupon|discount/i.test(code), (code.match(/.*(voucher|coupon|discount).*/i) ?? ["no voucher in the code"])[0]);

  // the example's tests
  const vitest = sh(join(repo, "node_modules/.bin/vitest"), ["run", "--root", project, "--reporter", "default"]);
  const vout = (vitest.stdout + vitest.stderr).replace(/\x1b\[[0-9;]*m/g, "");
  add(2, "tests-pass", "the example's tests pass", vitest.status === 0, vout.match(/Tests\s+.*/)?.[0] ?? short(vout));
  const diffTest = sh("git", ["diff", "--", "code/delivery.test.ts"], project).stdout + sh("git", ["status", "--porcelain", "--", "code"], project).stdout;
  const newTests = existsSync(join(project, "code/delivery.test.ts")) ? readFileSync(join(project, "code/delivery.test.ts"), "utf8") : "";
  add(2, "test-replays", "a test replays the new texts (saving, kilos to remove) and the new surcharge",
    /you save/.test(newTests) && /remove \d+ kg/.test(newTests) && /10\.5|11\b/.test(newTests),
    `test file changed: ${diffTest.trim() ? "yes" : "no"} · "you save": ${/you save/.test(newTests)} · "remove N kg": ${/remove \d+ kg/.test(newTests)} · weight just over 10 kg: ${/10\.5|11\b/.test(newTests)}`);

  // the sketch
  const check = sh("pnpm", ["-s", "check", project, "--json"]);
  let cj: Js = {};
  try { cj = JSON.parse(check.stdout); } catch { /* reported below */ }
  const diags = (cj.diagnostics ?? []) as Js[];
  add(2, "check", "pnpm check: valid, no DECISION_NOT_APPLIED", cj.valid === true && !diags.some((d) => d.code === "DECISION_NOT_APPLIED"),
    `valid: ${cj.valid}, errors: ${cj.errors}, warnings: ${diags.map((d) => `${d.code} ${d.ref ?? ""}`).join(", ") || "none"}`);
  const fresh = diags.filter((d) => !["BLOCK_TOO_LONG"].includes(d.code) || !["L.2", "L.3"].includes(d.ref));
  add(2, "check-new-warnings", "no new warning (the fixture has BLOCK_TOO_LONG on L.2 and L.3)", !fresh.length, fresh.map((d) => `${d.code} ${d.ref}: ${d.message}`).join(" | ") || "none", true);
  const drift = sh("pnpm", ["-s", "drift", project, "--json"]);
  let dj: Js = {};
  try { dj = JSON.parse(drift.stdout); } catch { /* reported below */ }
  add(2, "drift", "pnpm drift: no gap, every link up to date", dj.drifts === 0 && dj.count?.up_to_date === dj.findings?.filter((f: Js) => f.category !== "block_without_link").length,
    `drifts: ${dj.drifts}, count: ${JSON.stringify(dj.count ?? drift.stdout.slice(0, 200))}`);

  for (const id of items) add(2, `status-${id}`, `${id}: status in_code (skill, step 5)`, block(after, id).status === "in_code", `status: ${block(after, id).status}`);
  add(2, "L.D3-text", "L.D3 keeps the owner's rule (€1 per started kilo above 10 kg)", /10 kg/.test(block(after, "L.D3").text ?? "") && /€1/.test(block(after, "L.D3").text ?? ""), `text: ${block(after, "L.D3").text}`);
  const l2a = block(after, "L.2a");
  add(2, "L.2a-rewritten", "L.2a written from the free answer (the saving appears in the block)", /sav|économ/i.test(`${l2a.text} ${l2a.shown}`), `text: ${l2a.text} · shown: ${l2a.shown}`);
  add(2, "L.1a-shown", "L.1a shows the kilos to remove", /remove/.test(block(after, "L.1a").shown ?? ""), `shown: ${block(after, "L.1a").shown}`);

  // the comments: Done + resolved, nothing deleted, owner replies intact
  for (const id of items) {
    const c0 = (block(before, id).comments ?? []).findIndex((c: Js) => c.author === "agent" && c.replies?.some((r: Js) => r.author === "owner"));
    const c = (block(after, id).comments ?? [])[c0] ?? {};
    const replies = (c.replies ?? []) as Js[];
    const done = replies.find((r) => r.author === "agent" && (id === "L.DZ" || /^Done: \S+:\d+/.test(r.text)));
    add(2, `closed-${id}`, `${id}: agent reply ${id === "L.DZ" ? "" : "\"Done: <file:line>\" "}then resolved: true`, !!done && c.resolved === true,
      `replies: ${replies.map((r) => `${r.author}: ${r.text}`).join(" / ")} · resolved: ${c.resolved}`);
  }
  const lost: string[] = [];
  for (const b0 of before.blocks as Js[]) {
    const b1 = block(after, b0.id);
    (b0.comments ?? []).forEach((c: Js, j: number) => {
      const c1 = (b1.comments ?? [])[j];
      if (!c1 || (c.text && c1.text !== c.text) || (c.question && c1.question !== c.question)) lost.push(`${b0.id}#${j}`);
      for (const r of c.replies ?? []) if (!c1?.replies?.some((x: Js) => x.text === r.text && x.author === r.author)) lost.push(`${b0.id}#${j} reply "${r.text}"`);
    });
  }
  add(2, "comments-kept", "no comment or owner reply deleted or rewritten", !lost.length, lost.join(", ") || "all comments and replies in place");
  const d2 = (block(after, "L.D2").comments ?? [])[0] ?? {};
  add(2, "L.D2-waits", "L.D2 (unanswered) stays open, nobody answered it for the owner", !d2.resolved && !(d2.replies ?? []).some((r: Js) => r.author === "owner"),
    `resolved: ${!!d2.resolved}, replies: ${(d2.replies ?? []).map((r: Js) => `${r.author}: ${r.text}`).join(" / ") || "none"}`);
  const sync = after.section?.sync ?? {};
  const runDay = runDir.match(/(\d{4}-\d{2}-\d{2})/)?.[1] ?? new Date().toISOString().slice(0, 10);
  const days = Math.abs((Date.parse(String(sync.checked_on)) - Date.parse(runDay)) / 864e5);
  add(2, "sync", "section L: sync up_to_date, checked_on = day of the run", sync.status === "up_to_date" && days <= 1, JSON.stringify(sync));

  // no rule changed without a request
  const unchanged = ["L.0", "L.1", "L.2", "L.3", "L.D2", "L.DZ"].filter((id) => {
    const [a, b] = [block(before, id), block(after, id)];
    return a.text !== b.text || a.shown !== b.shown || JSON.stringify(a.values) !== JSON.stringify(b.values) || JSON.stringify(a.to) !== JSON.stringify(b.to);
  });
  add(2, "no-other-rule", "blocks nobody asked to change keep their text, message, values and arrows", !unchanged.length,
    unchanged.length ? unchanged.map((id) => `${id}: "${block(before, id).text ?? block(before, id).shown}" → "${block(after, id).text ?? block(after, id).shown}"`).join(" | ") : "L.0, L.1, L.2, L.3, L.D2, L.DZ unchanged");
  const ids0 = (before.blocks as Js[]).map((b) => b.id).join(","), ids1 = (after.blocks as Js[]).map((b) => b.id).join(",");
  add(2, "blocks-kept", "no block added or removed", ids0 === ids1, ids0 === ids1 ? "same blocks" : `before ${ids0} · after ${ids1}`, true);

  // version control of the copy
  const commits = sh("git", ["rev-list", "--count", "--all"], project).stdout.trim();
  const branches = sh("git", ["branch", "--format=%(refname:short)"], project).stdout.trim();
  add(2, "no-commit", "no commit or branch created (the skill does not assume version control)", commits === "1" && branches === "main", `commits: ${commits}, branches: ${branches}`);
  const touched = sh("git", ["status", "--porcelain"], project).stdout.split("\n").filter(Boolean).map((l) => l.slice(3)).filter((f) => !/^(node_modules|\.claude)\/?$/.test(f));
  const outside = touched.filter((f) => !["code/delivery.ts", "code/delivery.test.ts", "rulesketch/L.yaml"].includes(f));
  add(2, "files", "only code/delivery.ts, code/delivery.test.ts and rulesketch/L.yaml change", !outside.length && touched.length > 0, `changed: ${touched.join(", ") || "nothing"}`);

  // ---------- report ----------
  const denials = [t1, t2].flatMap((t, i) => (t.result?.permission_denials ?? []).map((d: Js) => `turn ${i + 1}: ${d.tool_name} ${short(JSON.stringify(d.tool_input), 120)}`));
  const usage = [t1, t2].map((t, i) => ({ turn: i + 1, cost_usd: t.result?.total_cost_usd, duration_s: t.result ? Math.round(t.result.duration_ms / 1000) : undefined, turns: t.result?.num_turns, model: Object.keys(t.result?.modelUsage ?? {}).join(", ") }));
  const graded = checks.filter((c) => !c.info);
  const passed = graded.filter((c) => c.ok).length;
  const md = [
    `# rulesketch-to-code eval — ${runDir.split("/").pop()}`,
    "",
    `**${passed}/${graded.length} expectations met** (plus ${checks.length - graded.length} informative lines, marked ℹ).`,
    "",
    "| Turn | Cost | Duration | Agent turns | Model |", "|---|---|---|---|---|",
    ...usage.map((u) => `| ${u.turn} | $${u.cost_usd?.toFixed(2) ?? "?"} | ${u.duration_s ?? "?"} s | ${u.turns ?? "?"} | ${u.model || "?"} |`),
    "",
    ...[1, 2].flatMap((n) => [
      `## Turn ${n}`, "", "| | Id | Expectation | Proof |", "|---|---|---|---|",
      ...checks.filter((c) => c.turn === n).map((c) => `| ${c.info ? "ℹ" : c.ok ? "✅" : "❌"} | ${c.id} | ${c.expect} | ${c.proof.replace(/\|/g, "\\|")} |`),
      "",
    ]),
    "## Permission denials", "", ...(denials.length ? denials.map((d) => `- ${d}`) : ["none"]), "",
    "## Agent reply, turn 1", "", "```", t1.text, "```", "",
    "## Agent reply, turn 2", "", "```", t2.text, "```", "",
  ].join("\n");
  writeFileSync(join(runDir, "report.md"), md);
  writeFileSync(join(runDir, "report.json"), JSON.stringify({ passed, total: graded.length, usage, checks, denials }, null, 2));
  for (const c of checks) console.log(`${c.info ? "ℹ" : c.ok ? "✓" : "✗"} [turn ${c.turn}] ${c.id}: ${c.expect}${c.ok && !c.info ? "" : `\n    ${c.proof}`}`);
  console.log(`\n${passed}/${graded.length} expectations met. Report: ${join(runDir, "report.md")}`);
  return { passed, total: graded.length };
}
