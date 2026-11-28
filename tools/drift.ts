// Sketch ↔ code drift check, on the command line. Mechanical: no agent, no version control.
// Usage: pnpm drift <project folder> [--root <code folder>] [--json] [--strict]
//                   [--section <id>[,<id>…]] [--update] [--accept <id>[,<id>…]]
// Exit: 0 = no drift · 1 = drift (code changed, link lost, ambiguous symbol; with --strict also
//       no fingerprint and lines only) · 2 = wrong usage or unreadable sketch.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { parseDocument } from "yaml";
import { loadSketch, findSketchFolder, SKETCH_DIR } from "../src/format/load.ts";
import { countErrors } from "../src/format/diagnostics.ts";
import { CATEGORIES, checkDrift, countDrifts, type Finding } from "../src/drift/drift.ts";

const USAGE =
  "Usage: pnpm drift <project folder> [--root <code folder>] [--json] [--strict] [--section <id,…>] [--update] [--accept <id,…>]\n" +
  "Next: run again with the folder that holds rulesketch/module.yaml; --root if the code is not in that folder.";
const args = process.argv.slice(2);
const json = args.includes("--json");
const strict = args.includes("--strict");
const updateOpt = args.includes("--update");
let rootOpt: string | undefined;
let accept: string[] = [];
let sectionsOpt: string[] = [];
const positional: string[] = [];
const unknown: string[] = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--root") rootOpt = args[++i];
  else if (a === "--section") sectionsOpt = (args[++i] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  else if (a === "--accept") accept = (args[++i] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  else if (["--json", "--strict", "--update"].includes(a)) continue;
  else if (a.startsWith("-")) unknown.push(a);
  else positional.push(a);
}
function usage(message: string): never {
  if (json) console.log(JSON.stringify({ usage: true, message, next: USAGE.split("\n")[1] }, null, 2));
  else console.error(`${message}\n${USAGE}`);
  process.exit(2);
}
if (unknown.length) usage(`Unknown option: ${unknown.join(", ")}.`);
if (positional.length !== 1) usage(positional.length ? "One folder at a time." : "Folder missing.");
if (args.includes("--root") && !rootOpt) usage("--root without a folder.");
if (args.includes("--accept") && !accept.length) usage("--accept without an id.");
if (args.includes("--section") && !sectionsOpt.length) usage("--section without an id.");

const base = process.env.INIT_CWD ?? process.cwd();
let folder: string;
try {
  folder = findSketchFolder(resolve(base, positional[0]));
} catch (e) {
  usage((e as Error).message);
}
// By default, the code is in the project: the folder that holds rulesketch/.
const root = resolve(base, rootOpt ?? (folder.split(sep).includes(SKETCH_DIR) ? folder.slice(0, folder.lastIndexOf(`${sep}${SKETCH_DIR}`)) : dirname(folder)));
if (!existsSync(root)) usage(`Code root not found: ${root}.`);

const c = loadSketch(folder);
// With --section, only errors of module.yaml and of the targeted sections count:
// a faulty neighbouring section (not yours) does not block the check of yours.
const targetFiles = new Set(["module.yaml", ...sectionsOpt.map((id) => c.module.sections.find((s) => s.id === id)?.file ?? `${id}.yaml`)]);
const blocking = c.diagnostics.filter((d) => !sectionsOpt.length || targetFiles.has(d.file));
if (countErrors(blocking))
  usage(`Sketch with ${countErrors(blocking)} format error(s). Next: pnpm check ${positional[0]}, fix, then run again.`);

const read = (path: string): string | null => {
  const p = resolve(root, path);
  if (p !== root && !p.startsWith(root + sep)) return null; // never outside the root
  try { return readFileSync(p, "utf8"); } catch { return null; }
};
const unknownSec = sectionsOpt.filter((id) => !c.sections[id]);
if (unknownSec.length) usage(`Unknown or unwritten section: ${unknownSec.join(", ")}.`);
// --section limits the report AND the write: refreshing one section does not touch the others.
const findings = checkDrift(c, read).filter((x) => !sectionsOpt.length || sectionsOpt.includes(x.section));

// Writing (only if asked): lines refreshed, missing fingerprints set; differing fingerprints
// replaced only for the ids passed to --accept. YAML comments and formatting are kept.
const written: string[] = [];
if (updateOpt || accept.length) {
  const byFile = new Map<string, Finding[]>();
  for (const x of findings) {
    if (!x.code_lines || x.index === undefined) continue;
    const f = c.module.sections.find((s) => s.id === x.section)?.file ?? `${x.section}.yaml`;
    byFile.set(f, [...(byFile.get(f) ?? []), x]);
  }
  for (const [f, xs] of byFile) {
    const path = join(folder, f);
    const doc = parseDocument(readFileSync(path, "utf8"));
    const blocks = (doc.toJS().blocks ?? []) as { id: string }[];
    let changed = false;
    for (const x of xs) {
      const accepted = accept.includes(x.ref) || accept.includes(x.section);
      const p = x.ref === x.section ? ["section", "code", x.index!] : ["blocks", blocks.findIndex((b) => b.id === x.ref), "code", x.index!];
      if ((updateOpt || accepted) && x.code_lines !== x.sketch_lines) { doc.setIn([...p, "lines"], x.code_lines); changed = true; }
      if ((updateOpt && !x.sketch_fingerprint) || (accepted && x.sketch_fingerprint !== x.code_fingerprint)) {
        doc.setIn([...p, "fingerprint"], x.code_fingerprint); changed = true;
        if (x.category === "code_changed" || x.category === "no_fingerprint") { x.category = "up_to_date"; x.message = `“${x.symbol}” lines ${x.code_lines}, fingerprint ${x.code_fingerprint} written`; }
      }
    }
    if (changed) {
      writeFileSync(path + ".tmp", doc.toString({ lineWidth: 0 }));
      renameSync(path + ".tmp", path); // atomic write
      written.push(f);
    }
  }
}

const toComplete = findings.filter((x) => x.category === "no_fingerprint" || x.category === "lines_only").length;
const nb = countDrifts(findings) + (strict ? toComplete : 0);
const count = Object.fromEntries(Object.keys(CATEGORIES).map((k) => [k, findings.filter((x) => x.category === k).length]));
const next = nb
  ? "Next: handle each drift (see the advice of its category), then run again."
  : toComplete
    ? "No drift. Next: complete the links (symbol, fingerprint), then run again with --strict."
    : "No drift: the sketch points to the code as it is.";

if (json) {
  console.log(JSON.stringify({ drifts: nb, folder, root, count, findings, advice: Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, v.advice])), written, next }, null, 2));
} else {
  console.log(`${relative(base, folder) || folder} against ${root}`);
  const order = Object.keys(CATEGORIES) as (keyof typeof CATEGORIES)[];
  for (const cat of order.slice().sort((a, b) => Number(CATEGORIES[b].drift) - Number(CATEGORIES[a].drift))) {
    const xs = findings.filter((x) => x.category === cat);
    if (!xs.length) continue;
    console.log(`\n${CATEGORIES[cat].drift ? "✗" : cat === "up_to_date" ? "✓" : "!"} ${cat} (${xs.length}) — ${CATEGORIES[cat].advice}`);
    for (const x of xs) console.log(`    ${x.ref.padEnd(8)} ${x.evidence}  ${x.message}`);
  }
  if (written.length) console.log(`\nWritten: ${written.join(", ")}`);
  console.log(`\n${next}`);
}
process.exit(nb ? 1 : 0);
