// Writing to disk (server side): where writing is allowed, file versions, atomic writes.
import { createHash, randomBytes } from "node:crypto";
import { lstatSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join, sep } from "node:path";
import { readFiles, SKETCH_DIR } from "../src/format/load.ts";
import { analyze } from "../src/format/analyze.ts";
import { TEXT_FIELDS, prepareWrite, Refusal, type TextField, type Operation } from "../src/format/write.ts";

export const TOKEN_HEADER = "x-rulesketch-token";
export const contentHash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

/** Version (content hash) of each file read: the interface sends it back when writing. */
export function versions(folder: string): Record<string, string> {
  return Object.fromEntries(Object.entries(readFiles(folder)).map(([n, c]) => [n, contentHash(c)]));
}

/** Writing only happens in a folder named rulesketch/ (or rulesketch/<module>/) of the opened project. */
export function writeAllowed(folder: string): { allowed: boolean; reason?: string } {
  const real = realpathSync(folder);
  const parts = real.split(sep);
  if (!parts.slice(-2).includes(SKETCH_DIR))
    return { allowed: false, reason: `Read only: this folder is not a project ${SKETCH_DIR}/ folder.` };
  return { allowed: true };
}

/** Path of the section file, if writing to it is allowed; otherwise Refusal. */
function sectionPath(folder: string, section: string): { name: string; path: string } {
  const p = writeAllowed(folder);
  if (!p.allowed) throw new Refusal(p.reason!);
  const files = readFiles(folder);
  let name = "module.yaml"; // empty section: the map (map comments, in module.yaml)
  if (section !== "") {
    const m = analyze({ "module.yaml": files["module.yaml"] ?? "" }).module;
    const entry = m.sections.find((s) => s.id === section);
    if (!entry) throw new Refusal(`Unknown section "${section}" in module.yaml.`);
    name = entry.file ?? `${entry.id}.yaml`;
    if (!/^[\w.-]+\.ya?ml$/.test(name) || name === "module.yaml") throw new Refusal(`File name refused "${name}".`);
  }
  const realFolder = realpathSync(folder);
  const path = join(realFolder, name);
  let st;
  try {
    st = lstatSync(path);
  } catch {
    throw new Refusal(`File ${name} missing.`);
  }
  if (st.isSymbolicLink() || !st.isFile()) throw new Refusal(`${name} is not a regular file: write refused.`);
  if (dirname(realpathSync(path)) !== realFolder) throw new Refusal(`${name} is outside the sketch folder: write refused.`);
  return { name, path };
}

/** Atomic write: temporary file in the same folder, then rename. */
function writeAtomic(path: string, content: string) {
  const tmp = join(dirname(path), `.${basename(path)}.${randomBytes(4).toString("hex")}.tmp`);
  try {
    writeFileSync(tmp, content, { encoding: "utf8", flag: "wx" });
    renameSync(tmp, path);
  } catch (e) {
    try {
      unlinkSync(tmp);
    } catch {}
    throw e;
  }
}

const ACTIONS = ["text", "comment_add", "comment_reply", "comment_resolve", "comment_remove", "comment_edit"];

function readOperation(d: Record<string, unknown>): Operation {
  const str = (k: string) => {
    if (typeof d[k] !== "string") throw new Refusal(`Field "${k}" expected (text).`);
    if ((d[k] as string).length > 20000) throw new Refusal("Text too long.");
    return d[k] as string;
  };
  const index = () => {
    if (!Number.isInteger(d.index) || (d.index as number) < 0) throw new Refusal("Field \"index\" expected.");
    return d.index as number;
  };
  const today = new Date().toISOString().slice(0, 10);
  const optRef = () => (d.ref === undefined || d.ref === null || d.ref === "" ? undefined : str("ref"));
  const num = (v: unknown, name: string) => {
    if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > 100000) throw new Refusal(`Field "${name}": number expected.`);
    return Math.round(v);
  };
  const optId = (v: unknown, name: string) => {
    if (v === undefined || v === null || v === "") return undefined;
    if (typeof v !== "string" || v.length > 200) throw new Refusal(`Field "${name}": id expected.`);
    return v;
  };
  switch (d.action) {
    case "text": {
      const ref = str("ref");
      const v = d.values;
      if (!v || typeof v !== "object" || Array.isArray(v) || !Object.keys(v).length) throw new Refusal("Field \"values\" expected.");
      const values: Partial<Record<TextField, string>> = {};
      for (const [field, value] of Object.entries(v)) {
        if (!(TEXT_FIELDS as readonly string[]).includes(field)) throw new Refusal(`Field "${field}" cannot be edited.`);
        if (typeof value !== "string" || value.length > 20000) throw new Refusal(`Value of "${field}": text expected.`);
        values[field as TextField] = value;
      }
      return { action: "text", ref, values, owner: { date: today } };
    }
    case "comment_add": {
      const at = d.at && typeof d.at === "object" ? { dx: num((d.at as Record<string, unknown>).dx, "at.dx"), dy: num((d.at as Record<string, unknown>).dy, "at.dy") } : undefined;
      // from the tool, the author is always the owner
      return { action: "comment_add", ref: optRef(), comment: { text: str("text"), author: "owner", date: today, at, arrow: optId(d.arrow, "arrow"), near: optId(d.near, "near"), on: optId(d.on, "on") } };
    }
    case "comment_reply":
      if (d.resolve !== undefined && typeof d.resolve !== "boolean") throw new Refusal("Field \"resolve\": true or false.");
      return { action: "comment_reply", ref: optRef(), index: index(), text: str("text"), author: "owner", date: today, resolve: d.resolve === true, option: typeof d.option === "string" ? d.option : undefined };
    case "comment_resolve":
      if (typeof d.resolved !== "boolean") throw new Refusal("Field \"resolved\" expected (true or false).");
      return { action: "comment_resolve", ref: optRef(), index: index(), resolved: d.resolved };
    case "comment_remove":
      return { action: "comment_remove", ref: optRef(), index: index() };
    case "comment_edit": {
      const reply = d.reply === undefined ? undefined : Number.isInteger(d.reply) && (d.reply as number) >= 0 ? (d.reply as number) : (() => { throw new Refusal("Field \"reply\": reply number."); })();
      return { action: "comment_edit", ref: optRef(), index: index(), reply, text: str("text") };
    }
  }
  throw new Refusal(`Unknown action (expected: ${ACTIONS.join(", ")}).`);
}

export interface WriteResponse { status: number; body: Record<string, unknown> }

/**
 * Request: { section, version, action, ref, … }. `version` = hash of the file when the interface read it.
 * 200 written · 409 the file changed on disk (nothing written) · 422 refused by the check · 400 bad request.
 */
export function handleWrite(folder: string, request: unknown): WriteResponse {
  try {
    if (!request || typeof request !== "object") throw new Refusal("Empty request.");
    const d = request as Record<string, unknown>;
    if (typeof d.section !== "string") throw new Refusal("Field \"section\" expected.");
    const op = readOperation(d);
    const { name, path } = sectionPath(folder, d.section);
    const current = readFileSync(path, "utf8");
    if (d.version !== contentHash(current))
      return { status: 409, body: { conflict: true, message: `${name} changed on disk since it was displayed. Nothing was written; the page is reloaded and your input kept.` } };
    const files = readFiles(folder);
    const after = prepareWrite({ ...files, [name]: current }, name, op);
    writeAtomic(path, after);
    return { status: 200, body: { ok: true, file: name, version: contentHash(after) } };
  } catch (e) {
    if (e instanceof Refusal) return { status: 422, body: { refused: true, message: e.message, diagnostics: e.diagnostics } };
    return { status: 500, body: { message: `Cannot write: ${(e as Error).message}` } };
  }
}
