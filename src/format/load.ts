// Reading a sketch folder from disk (Node side: server and command).
// Only reads the files of the folder itself (no subfolder): *.yaml, *.yml, *.layout.json.
import { diag } from "./diagnostics.ts";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { analyze, type SketchFiles } from "./analyze.ts";
import type { LoadedSketch } from "./schema.ts";

/** Name of the folder a project keeps its sketch in. */
export const SKETCH_DIR = "rulesketch";

/** Finds the folder that holds module.yaml: the given folder, its rulesketch/ subfolder, or rulesketch/<module>/. */
export function findSketchFolder(folder: string): string {
  const base = resolve(folder);
  if (!existsSync(base)) throw new Error(`Folder not found: ${base}. Next: check the path, or ask the owner where the project is.`);
  const candidates = [base, join(base, SKETCH_DIR)];
  const sub = join(base, SKETCH_DIR);
  if (existsSync(sub) && statSync(sub).isDirectory()) for (const name of readdirSync(sub).sort()) candidates.push(join(sub, name));
  for (const c of candidates) if (existsSync(join(c, "module.yaml"))) return c;
  throw new Error(`No module.yaml in ${base} (nor in ${base}/${SKETCH_DIR}/). Next: give the project folder that holds ${SKETCH_DIR}/module.yaml, or ask the owner to create the sketch.`);
}

export function readFiles(sketchFolder: string): SketchFiles {
  const f: SketchFiles = {};
  for (const name of readdirSync(sketchFolder)) {
    if (!/\.(ya?ml|layout\.json)$/.test(name)) continue;
    const path = join(sketchFolder, name);
    if (statSync(path).isFile()) f[name] = readFileSync(path, "utf8");
  }
  return f;
}

export function loadSketch(sketchFolder: string): LoadedSketch {
  return analyze(readFiles(sketchFolder));
}

/** A module opened by the tool: its key (in the address) and its sketch folder. */
export interface OpenModule { key: string; folder: string }

/** Key of a module: the name of the project folder (the one holding rulesketch/), lowercase without spaces. */
export function moduleKey(sketchFolder: string): string {
  let d = sketchFolder;
  if (basename(d) === SKETCH_DIR) d = dirname(d);
  else if (basename(dirname(d)) === SKETCH_DIR) d = dirname(dirname(d)) + "/" + basename(d);
  return basename(d).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9_-]+/g, "-");
}

/**
 * The given folder is a module (module.yaml found): a single module.
 * Otherwise, each of its subfolders that is a module: several modules (home page).
 */
export function findModules(folder: string, o: { withSamples?: boolean } = {}): { several: boolean; modules: OpenModule[] } {
  try {
    const d = findSketchFolder(folder);
    return { several: false, modules: [{ key: moduleKey(d), folder: d }] };
  } catch (e) {
    const base = resolve(folder);
    if (!existsSync(base) || !statSync(base).isDirectory()) throw e;
    const modules: OpenModule[] = [];
    for (const name of readdirSync(base).sort()) {
      const sub = join(base, name);
      if (name.startsWith(".") || !statSync(sub).isDirectory()) continue;
      try {
        const d = findSketchFolder(sub);
        // sample module (sample: true in module.yaml): hidden from a folder of several modules, unless asked
        if (!o.withSamples && /^sample:\s*true\b/m.test(readFileSync(join(d, "module.yaml"), "utf8"))) continue;
        modules.push({ key: moduleKey(d), folder: d });
      } catch {}
    }
    if (!modules.length) throw new Error(`${(e as Error).message.split(". Next")[0]}, and no subfolder is a module. Next: give a project folder (with ${SKETCH_DIR}/module.yaml), or a folder that holds several projects.`);
    const seen = new Set<string>();
    for (const m of modules) {
      let k = m.key, i = 2;
      while (seen.has(k)) k = `${m.key}-${i++}`;
      m.key = k;
      seen.add(k);
    }
    return { several: true, modules };
  }
}

/** "see" pointing to another module (`kitchen:K.omelette`): checked only when the modules are read together.
 * Adds UNKNOWN_SEE_OTHER_MODULE to the diagnostics of the citing module. */
export function checkSeeAcrossModules(loaded: { key: string; c: LoadedSketch }[]) {
  const rows = new Map(loaded.map(({ key, c }) => [key, new Set(Object.values(c.tables).flatMap((t) => t.rows.map((r) => r.id)))]));
  for (const { c } of loaded)
    for (const [id, sec] of Object.entries(c.sections)) {
      const file = c.module.sections.find((s) => s.id === id)?.file ?? `${id}.yaml`;
      for (const b of sec.blocks)
        for (const v of b.see) {
          const i = v.indexOf(":");
          if (i < 0) continue;
          const [mod, ref] = [v.slice(0, i), v.slice(i + 1)];
          const r = rows.get(mod);
          if (!r || !r.has(ref))
            c.diagnostics.push(diag("UNKNOWN_SEE_OTHER_MODULE", file, `"see" cites ${v}: ${r ? `no row ${ref} in module ${mod}` : `no module ${mod} opened with this one`}`, { ref: b.id }));
        }
    }
}
