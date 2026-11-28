// Starts rulesketch on a folder: pnpm dev <folder>
// The folder is a project (with rulesketch/module.yaml), or a folder holding several projects (home page).
import { relative, resolve } from "node:path";
import { findModules, loadSketch, type OpenModule } from "../src/format/load.ts";
import { countErrors } from "../src/format/diagnostics.ts";
import { start } from "./server.ts";

const arg = process.argv[2];
if (!arg) {
  console.error("Usage: pnpm dev <project folder, or folder of several projects>\nNext: run again with the folder that holds rulesketch/module.yaml (example: pnpm dev examples/kitchen), or a folder of projects (example: pnpm dev examples).");
  process.exit(2);
}
let opened: { several: boolean; modules: OpenModule[] };
const path = resolve(process.env.INIT_CWD ?? process.cwd(), arg);
try {
  opened = findModules(path);
} catch (e) {
  console.error((e as Error).message);
  process.exit(2);
}
const { url } = await start(path, { port: Number(process.env.PORT ?? 5178), open: !process.env.RULESKETCH_NO_OPEN });
const n = opened.modules.reduce((t, m) => t + countErrors(loadSketch(m.folder).diagnostics), 0);
const names = opened.modules.map((m) => relative(process.cwd(), m.folder) || m.folder).join(", ");
console.log(`rulesketch — ${opened.several ? `${opened.modules.length} modules: ` : ""}${names}\nOpen at ${url}   (Ctrl+C to stop)`);
console.log(n ? `${n} error(s) in the sketch: they are shown in the page. Next: fix the files, the page updates by itself (details: pnpm check ${arg}).` : opened.several ? "Next: choose a module on the home page. The page updates by itself when a file changes." : "Next: click a section on the map. The page updates by itself when a file changes.");
