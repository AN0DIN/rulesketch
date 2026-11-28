// Changes to a section file, made character by character.
// The whole file is never rewritten: only the targeted piece is replaced or inserted,
// from the positions given by the yaml library. Comments, key order,
// quotes and formatting of the rest of the file stay as they are.
// Pure module (no Node, no React): used by the server and the tests.
import { isMap, isPair, isScalar, isSeq, parseDocument, type Pair, type YAMLMap, type YAMLSeq } from "yaml";
import { analyze, type SketchFiles } from "./analyze.ts";
import type { Diagnostic } from "./diagnostics.ts";

export const TEXT_FIELDS = ["text", "shown", "term"] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

/** New comment: the fields of the format (src/format/schema.ts, Comment). */
export interface NewComment {
  text: string; author: "owner" | "agent"; date?: string;
  at?: { dx: number; dy: number }; arrow?: string; near?: string; on?: string;
}

/**
 * `ref`: block that holds the comment; absent: free comment of the section,
 * or (in module.yaml) of the map.
 */
export type Operation =
  | { action: "text"; ref: string; values: Partial<Record<TextField, string>>; owner?: { date: string } } // owner: edited from the page, so the rule becomes decided and the edit leaves a trace
  | { action: "comment_add"; ref?: string; comment: NewComment }
  | { action: "comment_reply"; ref?: string; index: number; text: string; author: "owner" | "agent"; date: string; resolve?: boolean; option?: string } // resolve: reply then resolve, in one write; option: the decision rewrites the block
  | { action: "comment_resolve"; ref?: string; index: number; resolved: boolean }
  | { action: "comment_remove"; ref?: string; index: number }
  | { action: "comment_edit"; ref?: string; index: number; reply?: number; text: string }; // the owner fixes their comment (or their reply number `reply`)

export class Refusal extends Error {
  constructor(message: string, readonly diagnostics: Diagnostic[] = []) {
    super(message);
  }
}

type Range = [number, number];
const q = (s: string) => JSON.stringify(s); // a JSON string is a valid double-quoted YAML string
const lineStart = (src: string, i: number) => src.lastIndexOf("\n", i - 1) + 1;
/** End of the line where the value ends (before an end-of-line comment, we insert after it). */
function lineEnd(src: string, i: number) {
  if (src[i - 1] === "\n") return i - 1; // block value ("|") that already includes the line break
  const n = src.indexOf("\n", i);
  return n < 0 ? src.length : n;
}
const replace = (src: string, [a, b]: Range, by: string) => src.slice(0, a) + by + src.slice(b);

function pair(m: YAMLMap, key: string): Pair | undefined {
  return m.items.find((p) => isPair(p) && isScalar(p.key) && p.key.value === key) as Pair | undefined;
}
function range(n: unknown): Range {
  const r = (n as { range?: [number, number, number] })?.range;
  if (!r) throw new Refusal("Position not found in the file.");
  return [r[0], r[1]];
}

function findBlock(src: string, ref: string, flowAllowed = false): YAMLMap {
  const doc = parseDocument(src, { uniqueKeys: true });
  if (doc.errors.length) throw new Refusal("The file is not readable: fix the YAML error first.");
  const blocks = doc.get("blocks", true);
  if (!isSeq(blocks)) throw new Refusal("The file has no \"blocks\" list.");
  const b = blocks.items.find((x) => isMap(x) && pair(x, "id") && (pair(x, "id")!.value as { value?: unknown })?.value === ref);
  if (!b || !isMap(b)) throw new Refusal(`Block or row ${ref} not found in the file.`);
  if (b.flow && !flowAllowed) throw new Refusal(`Block ${ref} is written on one line ({ … }): the tool cannot edit it yet.`);
  return b;
}

/** Inserts a new key at the end of the block, at the same indentation as its other keys. */
function insertKey(src: string, b: YAMLMap, text: string): string {
  const first = b.items[0] as Pair, last = b.items.at(-1) as Pair;
  const start = range(first.key)[0];
  const indent = " ".repeat(start - lineStart(src, start));
  const end = lineEnd(src, range(last.value ?? last.key)[1]);
  return src.slice(0, end) + `\n${indent}${text}` + src.slice(end);
}

type Js = Record<string, unknown>;
/** A comment on one line, keys in the order of the format. */
export function commentLine(c: Js): string {
  const ORDER = ["text", "author", "awaits", "date", "resolved", "observed", "problem", "question", "options", "at", "arrow", "near", "on", "replies"];
  const val = (k: string, v: unknown): string => {
    if (k === "at") return `{ dx: ${Math.round((v as Js).dx as number)}, dy: ${Math.round((v as Js).dy as number)} }`;
    if (Array.isArray(v)) return `[ ${(v as Js[]).map((r) => `{ ${Object.keys(r).filter((x) => r[x] !== undefined).map((x) => `${x}: ${val(x, r[x])}`).join(", ")} }`).join(", ")} ]`;
    if (typeof v === "boolean" || k === "author" || k === "awaits" || k === "key") return String(v);
    return q(String(v));
  };
  const keys = [...ORDER.filter((k) => k in c), ...Object.keys(c).filter((k) => !ORDER.includes(k))];
  const kept = keys.filter((k) => c[k] !== undefined && !(k === "resolved" && c[k] === false) && !(k === "replies" && !(c[k] as unknown[]).length));
  return `{ ${kept.map((k) => `${k}: ${val(k, c[k])}`).join(", ")} }`;
}

/** The map that holds the list: block (ref), otherwise the section header, otherwise the root (module.yaml). */
function holder(src: string, ref?: string): YAMLMap {
  if (ref) return findBlock(src, ref, true);
  const doc = parseDocument(src, { uniqueKeys: true });
  if (doc.errors.length) throw new Refusal("The file is not readable: fix the YAML error first.");
  const m = doc.get("section", true) ?? doc.contents;
  if (!isMap(m) || !m.items.length) throw new Refusal("Header not found in the file.");
  return m as YAMLMap;
}

/** Replaces (or adds, or removes if `rendered` is null) a key of the holder, character by character. */
function setKey(src: string, m: YAMLMap, key: string, rendered: string | null): string {
  const p = pair(m, key);
  if (!p) {
    if (rendered === null) return src;
    if (!m.flow) return insertKey(src, m, rendered);
    const end = src.lastIndexOf("}", range(m)[1]);
    return src.slice(0, end).replace(/\s*$/, "") + `, ${rendered} ` + src.slice(end);
  }
  const a = range(p.key)[0];
  const zv = p.value ? range(p.value)[1] : range(p.key)[1] + 1;
  const z = src[zv - 1] === "\n" ? zv - 1 : zv;
  if (rendered !== null) return replace(src, [a, z], rendered);
  if (m.flow) return src.slice(0, src.lastIndexOf(",", a)) + src.slice(z);
  const d = lineStart(src, a);
  return d > 0 ? src.slice(0, d - 1) + src.slice(lineEnd(src, z)) : src.slice(0, d) + src.slice(lineEnd(src, z) + 1);
}

/** Rewrites only the holder's "comments" key (one line per comment); empty list: the key disappears. */
function writeList(src: string, m: YAMLMap, list: Js[]): string {
  const first = range((m.items[0] as Pair).key)[0];
  const indent = " ".repeat(first - lineStart(src, first));
  if (!list.length) return setKey(src, m, "comments", null);
  return setKey(src, m, "comments", m.flow ? `comments: [ ${list.map(commentLine).join(", ")} ]` : `comments:${list.map((c) => `\n${indent}  - ${commentLine(c)}`).join("")}`);
}

function readList(m: YAMLMap): Js[] {
  const v = pair(m, "comments")?.value;
  return isSeq(v) ? (v.toJSON() as Js[]) : [];
}

/** Applies the operation to the file text and returns the new text (without writing anything). */
export function apply(src: string, op: Operation): string {
  if (op.action === "text") {
    const old = (findBlock(src, op.ref).toJSON() ?? {}) as Js;
    // one field after another, re-reading positions each time
    for (const [field, value] of Object.entries(op.values)) {
      if (!(TEXT_FIELDS as readonly string[]).includes(field)) throw new Refusal(`Field "${field}" cannot be edited.`);
      if (value === undefined) continue;
      const b = findBlock(src, op.ref);
      const p = pair(b, field);
      if (p?.value) src = replace(src, range(p.value), q(value));
      else if (value !== "") src = insertKey(src, b, `${field}: ${q(value)}`);
    }
    if (op.owner) {
      // the owner rewrote the rule: it is decided, and a resolved comment keeps what it said before (history, and for the agent to align the rest)
      const before = Object.keys(op.values).map((f) => `${f}: ${String(old[f] ?? "") || "empty"}`).join("; ");
      src = setKey(src, findBlock(src, op.ref), "status", "status: decided");
      const m = findBlock(src, op.ref);
      src = writeList(src, m, [...readList(m), { text: `Rewrote the rule. Before, ${before}`, author: "owner", date: op.owner.date, resolved: true }]);
    }
    return src;
  }
  const m = holder(src, op.ref);
  const list = readList(m);
  if (op.action === "comment_add") {
    const c = op.comment;
    if (!c.text?.trim()) throw new Refusal("Empty comment.");
    return writeList(src, m, [...list, { ...c, text: c.text.trim() } as unknown as Js]);
  }
  const it = list[op.index];
  if (!it) throw new Refusal(`Comment no. ${op.index + 1} (${op.ref ?? "free"}) not found: the file may have changed.`);
  // reply and resolution: only this comment changes, in place (the others keep their formatting)
  const node = (pair(m, "comments")!.value as YAMLSeq).items[op.index];
  switch (op.action) {
    case "comment_reply": {
      if (!op.text.trim()) throw new Refusal("Empty reply.");
      if (op.option !== undefined) return applyDecision(apply(src, { ...op, option: undefined }), op.ref, (it.options as Js[] | undefined)?.find((o) => o.key === op.option), op.option);
      if (op.resolve) return apply(apply(src, { ...op, resolve: false }), { action: "comment_resolve", ref: op.ref, index: op.index, resolved: true });
      const replies = [...((it.replies as Js[]) ?? []), { text: op.text.trim(), author: op.author, date: op.date }];
      if (isMap(node)) return setKey(src, node as YAMLMap, "replies", commentLine({ replies }).slice(2, -2));
      it.replies = replies;
      break;
    }
    case "comment_resolve":
      if (isMap(node)) return setKey(src, node as YAMLMap, "resolved", op.resolved ? "resolved: true" : null);
      it.resolved = op.resolved;
      break;
    case "comment_edit": {
      if (!op.text.trim()) throw new Refusal("Empty text.");
      if (op.reply === undefined) {
        if (it.author === "agent") throw new Refusal("Only an owner comment can be edited.");
        if (isMap(node)) return setKey(src, node as YAMLMap, "text", `text: ${q(op.text.trim())}`);
        it.text = op.text.trim();
        break;
      }
      const replies = [...((it.replies as Js[]) ?? [])];
      const r = replies[op.reply];
      if (!r) throw new Refusal("Reply not found: the file may have changed.");
      if (r.author === "agent") throw new Refusal("Only an owner reply can be edited.");
      replies[op.reply] = { ...r, text: op.text.trim() };
      if (isMap(node)) return setKey(src, node as YAMLMap, "replies", commentLine({ replies }).slice(2, -2));
      it.replies = replies;
      break;
    }
    case "comment_remove":
      if ((it.replies as unknown[] | undefined)?.length) throw new Refusal("This comment has replies: mark it resolved instead of removing it.");
      list.splice(op.index, 1);
      break;
  }
  return writeList(src, m, list);
}

/**
 * A decision rewrites the rule: the chosen option replaces the block text with its `rule` (if it has one;
 * the `keep: true` option has none and keeps the text) and the block gets "status: decided".
 */
function applyDecision(src: string, ref: string | undefined, option: Js | undefined, key: string): string {
  if (!option) throw new Refusal(`Option ${key} not found in this comment.`);
  if (!ref) return src;
  try {
    findBlock(src, ref);
  } catch {
    return src; // free comment: nothing to rewrite
  }
  if (typeof option.rule === "string") src = apply(src, { action: "text", ref, values: { text: option.rule } });
  return setKey(src, findBlock(src, ref), "status", "status: decided");
}

const diagKey = (d: Diagnostic) => `${d.code}|${d.file}|${d.ref ?? ""}|${d.message}`;

/**
 * Applies the operation then runs the convention check on the whole sketch.
 * Refuses (Refusal, with the diagnostics) if the write would introduce a new error.
 */
export function prepareWrite(files: SketchFiles, name: string, op: Operation): string {
  const before = files[name];
  if (before === undefined) throw new Refusal(`File ${name} missing.`);
  const after = apply(before, op);
  const dBefore = new Set(analyze(files).diagnostics.filter((d) => d.severity === "error").map(diagKey));
  const dAfter = analyze({ ...files, [name]: after }).diagnostics;
  const fresh = dAfter.filter((d) => d.severity === "error" && !dBefore.has(diagKey(d)));
  if (fresh.length) throw new Refusal(fresh.map((d) => `${d.message}. ${d.hint}`).join(" "), fresh);
  return after; // errors already present before: they do not come from this change
}
