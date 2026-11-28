// Convention check on the command line.
// Usage: pnpm check <folder> [--json]
// Exit: 0 = valid (warnings possible) · 1 = errors in the sketch · 2 = wrong usage.
import { relative, resolve } from "node:path";
import { loadSketch, checkSeeAcrossModules, findModules, type OpenModule } from "../src/format/load.ts";
import { countOpen, allComments } from "../src/format/schema.ts";
import { countErrors, position, nextStep } from "../src/format/diagnostics.ts";

const USAGE = "Usage: pnpm check <project folder> [--json]\nNext: run again with the folder that holds rulesketch/module.yaml (example: pnpm check examples/kitchen).";
const args = process.argv.slice(2);
const json = args.includes("--json");
const unknown = args.filter((a) => a.startsWith("-") && a !== "--json");
const positional = args.filter((a) => !a.startsWith("-"));

function usage(message: string): never {
  if (json) console.log(JSON.stringify({ valid: false, usage: true, message, next: USAGE.split("\n")[1] }, null, 2));
  else console.error(message.includes("Next") ? message : `${message}\n${USAGE}`);
  process.exit(2);
}
if (unknown.length) usage(`Unknown option: ${unknown.join(", ")}.`);
if (positional.length !== 1) usage(positional.length ? "One folder at a time." : "Folder missing.");

const base = process.env.INIT_CWD ?? process.cwd();
let modules: OpenModule[];
try {
  modules = findModules(resolve(base, positional[0]), { withSamples: true }).modules; // one project, or a folder of several projects
} catch (e) {
  usage((e as Error).message);
}
const shortName = positional[0];
let total = 0;
const reports = [];
const loaded = modules.map((m) => ({ ...m, c: loadSketch(m.folder) }));
if (loaded.length > 1) checkSeeAcrossModules(loaded); // alone, a module does not see the others
for (const { folder, c } of loaded) {
  const d = c.diagnostics;
  total += countErrors(d);
  const nbBlocks = Object.values(c.sections).reduce((n, s) => n + s.blocks.length, 0);
  const nbRows = Object.values(c.tables).reduce((n, t) => n + t.rows.length, 0);
  const points = allComments(c);
  if (json) {
    reports.push({ valid: countErrors(d) === 0, folder, errors: countErrors(d), warnings: d.length - countErrors(d), open_comments: countOpen(points), diagnostics: d, next: nextStep(d, shortName) });
    continue;
  }
  const read = Object.keys(c.sections).length + Object.keys(c.tables).length;
  console.log(`${relative(base, folder) || folder}: ${read} section(s) read, ${nbBlocks} blocks${nbRows ? `, ${nbRows} table rows` : ""}${points.length ? `, ${countOpen(points)} open comment(s) out of ${points.length}` : ""}.`);
  for (const x of d) {
    console.log(`${x.severity === "error" ? "✗" : "!"} ${position(x)} [${x.code}] ${x.message}`);
    console.log(`    → ${x.hint}`);
  }
  console.log(nextStep(d, shortName));
}
if (json) console.log(JSON.stringify(reports.length === 1 ? reports[0] : { valid: total === 0, modules: reports }, null, 2));
process.exit(total ? 1 : 0);
