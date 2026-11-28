// Reading and checking a sketch folder, from the content of its files.
// Pure module (no disk access, no React): used by the command, the server and the tests.
import { LineCounter, isMap, isPair, isScalar, parseDocument, type Document } from "yaml";
import type { z } from "zod";
import { Layout, Module, Section, Table, type LoadedSketch } from "./schema.ts";
import { diag, type Diagnostic } from "./diagnostics.ts";
import { checkConvention, type Locate } from "./convention.ts";

type Path = (string | number)[];
interface Parsed { data: unknown; doc: Document; lc: LineCounter }

function readYaml(name: string, src: string, out: Diagnostic[]): Parsed | null {
  const lc = new LineCounter();
  const doc = parseDocument(src, { lineCounter: lc, prettyErrors: false, uniqueKeys: true });
  if (doc.errors.length) {
    for (const e of doc.errors) {
      const p = e.linePos?.[0] ?? (e.pos ? lc.linePos(e.pos[0]) : undefined);
      const first = e.message.split("\n")[0].replace(/ at line \d+, column \d+:?$/, "");
      out.push(diag(e.code === "DUPLICATE_KEY" ? "DUPLICATE_KEY" : "YAML_UNREADABLE", name, e.code === "DUPLICATE_KEY" ? "key present twice" : `unreadable YAML: ${first}`, { line: p?.line, column: p?.col }));
    }
    return null;
  }
  return { data: doc.toJS(), doc, lc };
}

/** Line and column of a node (or of the key `key` in that node). */
function locate(parsed: Parsed | undefined, path: Path, key?: string): { line?: number; column?: number } {
  if (!parsed) return {};
  for (let n = path.length; n >= 0; n--) {
    const node = n === 0 ? parsed.doc.contents : (parsed.doc.getIn(path.slice(0, n), true) as unknown);
    if (!node || typeof node !== "object") continue;
    let range = (node as { range?: [number, number, number] }).range;
    if (key !== undefined && n === path.length && isMap(node)) {
      const pair = node.items.find((it) => isPair(it) && isScalar(it.key) && it.key.value === key);
      if (pair && isScalar(pair.key) && pair.key.range) range = pair.key.range;
    }
    if (range) {
      const p = parsed.lc.linePos(range[0]);
      return { line: p.line, column: p.col };
    }
  }
  return {};
}

function refOf(data: unknown, path: Path): string | undefined {
  if ((path[0] !== "blocks" && path[0] !== "rows") || typeof path[1] !== "number") return undefined;
  const b = (data as Record<string, { id?: unknown }[] | undefined>)?.[path[0]]?.[path[1]];
  return typeof b?.id === "string" ? b.id : undefined;
}

function fromZod(name: string, e: z.ZodError, parsed: Parsed, out: Diagnostic[]) {
  for (const i of e.issues) {
    const path = i.path as Path;
    const ref = refOf(parsed.data, path);
    if (i.code === "unrecognized_keys") {
      for (const k of i.keys) out.push(diag("UNKNOWN_KEY", name, `unknown key "${k}"`, { ref, ...locate(parsed, path, k) }));
    } else if (path.at(-1) === "type" && path[0] === "blocks") {
      out.push(diag("UNKNOWN_TYPE", name, i.message, { ref, ...locate(parsed, path) }));
    } else if (path.at(-1) === "pace" && path[0] === "blocks") {
      out.push(diag("UNKNOWN_PACE", name, i.message, { ref, ...locate(parsed, path) }));
    } else {
      out.push(diag("SCHEMA", name, `${path.join(".") || "(root)"}: ${i.message}`, { ref, ...locate(parsed, path) }));
    }
  }
}

export type SketchFiles = Record<string, string>; // name (without folder) -> content

export function analyze(files: SketchFiles): LoadedSketch {
  const diagnostics: Diagnostic[] = [];
  const empty: LoadedSketch = { module: { schema: 1, module: "?", sections: [], memo: [], comments: [], map: { links: [] } }, sections: {}, tables: {}, layouts: {}, diagnostics };
  if (files["module.yaml"] === undefined) {
    diagnostics.push(diag("FILE_MISSING", "module.yaml", "module.yaml missing from the sketch folder"));
    return empty;
  }
  const parsedModule = readYaml("module.yaml", files["module.yaml"], diagnostics);
  if (!parsedModule) return empty;
  const m = Module.safeParse(parsedModule.data);
  if (!m.success) {
    fromZod("module.yaml", m.error, parsedModule, diagnostics);
    return empty;
  }
  const parsed: Record<string, Parsed> = { "module.yaml": parsedModule };
  const sections: Record<string, Section> = {};
  const tables: LoadedSketch["tables"] = {};
  const layouts: LoadedSketch["layouts"] = {};
  const declared = new Set<string>(["module.yaml"]);

  m.data.sections.forEach((s, i) => {
    const name = s.file ?? `${s.id}.yaml`;
    if (!/^[\w.-]+\.ya?ml$/.test(name)) {
      diagnostics.push(diag("FILE_NAME_REFUSED", "module.yaml", `section ${s.id}: file name refused "${name}"`, locate(parsedModule, ["sections", i, "file"])));
      return;
    }
    declared.add(name);
    const src = files[name];
    if (src === undefined) {
      if (s.state === "written") diagnostics.push(diag("FILE_MISSING", "module.yaml", `section ${s.id} declared written but ${name} is missing`, locate(parsedModule, ["sections", i])));
      return;
    }
    const p = readYaml(name, src, diagnostics);
    if (!p) return;
    parsed[name] = p;
    if (s.kind === "table") {
      const t = Table.safeParse(p.data);
      if (!t.success) return fromZod(name, t.error, p, diagnostics);
      if (t.data.table.id !== s.id)
        diagnostics.push(diag("SECTION_ID_MISMATCH", name, `table.id is "${t.data.table.id}", module.yaml expects "${s.id}"`, locate(p, ["table", "id"])));
      tables[s.id] = t.data;
      return;
    }
    const r = Section.safeParse(p.data);
    if (!r.success) return fromZod(name, r.error, p, diagnostics);
    if (r.data.section.id !== s.id)
      diagnostics.push(diag("SECTION_ID_MISMATCH", name, `section.id is "${r.data.section.id}", module.yaml expects "${s.id}"`, locate(p, ["section", "id"])));
    sections[s.id] = r.data;
  });

  // Files in the folder that the tool would ignore: an error, not silence.
  const sectionIds = new Set(m.data.sections.map((s) => s.id));
  for (const name of Object.keys(files).sort()) {
    if (/\.ya?ml$/.test(name) && !declared.has(name)) diagnostics.push(diag("FILE_NOT_DECLARED", name, `${name} is declared by no section of module.yaml`));
    const d = name.match(/^(.+)\.layout\.json$/);
    if (!d) continue;
    const key = d[1];
    if (key !== "map" && !sections[key]) {
      if (tables[key]) {
        diagnostics.push(diag("FILE_NOT_DECLARED", name, `layout of a table (${key}): a table has no layout`));
        continue;
      }
      diagnostics.push(diag("FILE_NOT_DECLARED", name, sectionIds.has(key) ? `layout of a section that was not read (${key})` : `no section "${key}" in module.yaml`));
      continue;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(files[name]);
    } catch (e) {
      diagnostics.push(diag("LAYOUT_UNREADABLE", name, `unreadable JSON: ${(e as Error).message}`));
      continue;
    }
    const r = Layout.safeParse(raw);
    if (!r.success) {
      diagnostics.push(diag("LAYOUT_UNREADABLE", name, r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")));
      continue;
    }
    const known = key === "map" ? sectionIds : new Set(sections[key].blocks.map((b) => b.id));
    for (const k of Object.keys(r.data)) if (!known.has(k)) diagnostics.push(diag("LAYOUT_UNKNOWN_ID", name, `"${k}" matches no ${key === "map" ? "section" : "block"}`));
    layouts[key] = r.data;
  }

  const loc: Locate = (file, path, key) => locate(parsed[file], path, key);
  diagnostics.push(...checkConvention({ module: m.data, sections, tables }, loc));
  return { module: m.data, sections, tables, layouts, diagnostics };
}
