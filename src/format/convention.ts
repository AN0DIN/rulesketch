// Convention rules of the sketch (beyond the schema). Pure module.
import type { Comment, Module, Section, Table } from "./schema.ts";
import { diag, type Diagnostic } from "./diagnostics.ts";

export type Locate = (file: string, path: (string | number)[], key?: string) => { line?: number; column?: number };
const noPosition: Locate = () => ({});
/** Quotes inside `text` / `shown`: typographic “ ” and straight ". They are added when displayed. */
const QUOTES = /[“”"]/;

// Heaviness limits (warnings for now).
export const MAX_WORDS_BLOCK = 18, MAX_WORDS_DEFINITION = 30, MAX_WORDS_SUMMARY = 15;
/** Comment that imitates an open question by its text (say it with `awaits` instead). */
export const OPEN_QUESTION_TEXT = /^\s*to\s+decide\s*:\s*/i;
/** Word count: isolated signs (·, →, ?, –) do not count. */
export const countWords = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
/** Technical name in a text: CamelCase, `backticks`, call a.b(), call chain "A → B". */
export function technicalName(t: string): string | undefined {
  return (
    t.match(/`[^`]+`/)?.[0] ??
    t.match(/\b[a-z]+[A-Z][A-Za-z0-9]*\b|\b[A-Z][a-z0-9]+[A-Z][A-Za-z0-9]*\b/)?.[0] ??
    t.match(/\b\w+\.\w+\(/)?.[0] ??
    t.match(/\b[A-Z]\w*\s*→\s*[A-Z]\w*\b/)?.[0]
  );
}
const normalize = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);
/** Two nearly identical texts: at least 60% of words in common (and 5 words at least). */
export function nearlyIdentical(a: string, b: string): boolean {
  const A = new Set(normalize(a)), B = new Set(normalize(b));
  if (A.size < 5 || B.size < 5) return false;
  let common = 0;
  for (const w of A) if (B.has(w)) common++;
  return common / Math.max(A.size, B.size) >= 0.6;
}

type Report = (code: string, message: string, path?: (string | number)[]) => void;
/** Where the list is: on an element (block, row), free in a section / a table, or on the map. */
type Place = { kind: "block"; to: Set<string> } | { kind: "row" } | { kind: "section"; blocks: Set<string> } | { kind: "table" } | { kind: "map"; sections: Set<string> };

/** Checks a list of comments according to the place that holds it. */
export function checkComments(list: Comment[], place: Place, at: Report, base: (string | number)[] = ["comments"]) {
  list.forEach((c, j) => {
    const here = [...base, j];
    const forbidden = (field: "arrow" | "near" | "on") => c[field] !== undefined && at("COMMENT_ANCHOR_NOT_ALLOWED", `"${field}" makes no sense here`, [...here, field]);
    if (place.kind === "block") {
      forbidden("near"), forbidden("on");
      if (c.arrow !== undefined && !place.to.has(c.arrow)) at("COMMENT_UNKNOWN_ANCHOR", `arrow to "${c.arrow}": this block has no arrow to it`, [...here, "arrow"]);
    } else if (place.kind === "row" || place.kind === "table") {
      forbidden("near"), forbidden("on"), forbidden("arrow");
    } else if (place.kind === "section") {
      forbidden("on"), forbidden("arrow");
      if (!c.near) at("COMMENT_WITHOUT_ANCHOR", "free comment without \"near\" (nearest block)", here);
      else if (!place.blocks.has(c.near)) at("COMMENT_UNKNOWN_ANCHOR", `"near" points to ${c.near}, not in the section`, [...here, "near"]);
    } else {
      forbidden("arrow");
      const a = c.on ?? c.near;
      if (!a || (c.on && c.near)) at("COMMENT_WITHOUT_ANCHOR", "map comment: \"on\" (section card) or \"near\" (free), one of the two", here);
      else if (!place.sections.has(a)) at("COMMENT_UNKNOWN_ANCHOR", `"${c.on ? "on" : "near"}" points to ${a}, which is not a section of the module`, [...here, c.on ? "on" : "near"]);
    }
    const free = place.kind === "section" || (place.kind === "map" && c.on === undefined);
    if (free && !c.at) at("COMMENT_WITHOUT_POSITION", "free comment without \"at\" (dx, dy from the anchor)", here);
    for (const field of ["text", "question"] as const) if (OPEN_QUESTION_TEXT.test(c[field] ?? "")) at("OPEN_QUESTION_IN_TEXT", `"To decide:" written in "${field}"`, [...here, field]);
    checkWriting(c, at, here);
  });
}

export const MAX_WORDS_OBSERVED = 35, MAX_WORDS_QUESTION = 25, MAX_WORDS_OPTION = 20;
/** Leave it as today: one of the options of a choice must say so. */
const STATUS_QUO = /leave (it|as is)|keep (it|as is)|no change|as (it is|today)/i;
/** Technical name for a comment: on top of technicalName, word_with_underscores, file.ext, path/to/file. */
const technical = (t: string) => technicalName(t) ?? t.match(/\b[a-z]+_[a-z_]+\b|\b\w+\.(cs|ts|json|yaml|asset)\b|\w+\/\w+\/\w+/)?.[0];

/** Writing: a comment says what it expects and stands on its own. */
function checkWriting(c: Comment, at: Report, here: (string | number)[]) {
  if (c.author === "owner") {
    if (!c.text) at("COMMENT_EMPTY", "owner comment without \"text\"", here);
    for (const k of ["awaits", "observed", "problem", "question", "options"] as const) if (c[k] !== undefined) at("COMMENT_AGENT_FIELD", `"${k}" is reserved for agent comments`, [...here, k]);
    return;
  }
  if (!c.awaits) at("COMMENT_WITHOUT_AWAITS", "agent comment without \"awaits\" (choice, information, opinion or nothing)", here);
  if (c.text !== undefined) at("COMMENT_AGENT_TEXT", "agent comment written as free \"text\"", [...here, "text"]);
  const missing = [!c.observed && "observed", c.awaits !== "nothing" && !c.problem && "problem", c.awaits !== "nothing" && !c.question && "question"].filter(Boolean);
  if (missing.length) at("COMMENT_INCOMPLETE", `missing ${missing.map((m) => `"${m}"`).join(", ")}`, here);
  if (c.question && !c.question.trim().endsWith("?")) at("COMMENT_QUESTION", "\"question\" does not end with a question mark", [...here, "question"]);
  const options = c.options ?? [];
  if (c.awaits === "choice") {
    const keys = options.map((o) => o.key).join("");
    if (options.length < 2 || options.length > 3 || !"ABC".startsWith(keys)) at("COMMENT_OPTIONS", `a choice needs 2 or 3 options A, B (, C); found: ${keys || "none"}`, [...here, "options"]);
    else {
      if (!options.some((o) => STATUS_QUO.test(o.text))) at("COMMENT_WITHOUT_STATUS_QUO", "no \"leave as is\" option", [...here, "options"]);
      if (options.filter((o) => o.recommended).length !== 1) at("COMMENT_WITHOUT_RECOMMENDATION", "there must be one, and only one, \"recommended: true\" option", [...here, "options"]);
    }
  } else if (options.length) at("COMMENT_OPTIONS", "options without \"awaits: choice\"", [...here, "options"]);
  const longs: [string, string | undefined, number][] = [["observed", c.observed, MAX_WORDS_OBSERVED], ["problem", c.problem, MAX_WORDS_OBSERVED], ["question", c.question, MAX_WORDS_QUESTION], ...options.map((o, i) => [`option ${o.key ?? i + 1}`, o.text, MAX_WORDS_OPTION] as [string, string, number])];
  for (const [name, t, max] of longs) if (t && countWords(t) > max) at("COMMENT_TOO_LONG", `"${name}": ${countWords(t)} words (${max} at most)`, here);
  for (const [name, t] of [["observed", c.observed], ["problem", c.problem], ["question", c.question], ...options.map((o) => [`option ${o.key}`, o.text])] as [string, string | undefined][]) {
    const n = t && technical(t);
    if (n) at("COMMENT_TECHNICAL", `"${name}" contains the technical name "${n}"`, here);
  }
}

export function checkConvention(c: { module: Module; sections: Record<string, Section>; tables?: Record<string, Table> }, loc: Locate = noPosition): Diagnostic[] {
  const out: Diagnostic[] = [];
  const tables = c.tables ?? {};
  const sectionIds = new Set<string>();
  c.module.sections.forEach((s, i) => {
    if (sectionIds.has(s.id)) out.push(diag("DUPLICATE_SECTION", "module.yaml", `section ${s.id} declared twice`, loc("module.yaml", ["sections", i])));
    sectionIds.add(s.id);
    if (s.summary && countWords(s.summary) > MAX_WORDS_SUMMARY)
      out.push(diag("SUMMARY_TOO_LONG", "module.yaml", `summary of ${s.id}: ${countWords(s.summary)} words (${MAX_WORDS_SUMMARY} at most)`, loc("module.yaml", ["sections", i, "summary"])));
  });
  c.module.map.links.forEach((l, i) => {
    for (const end of [l.from, l.to])
      if (!sectionIds.has(end))
        out.push(diag("MAP_UNKNOWN_SECTION", "module.yaml", `link ${l.from} → ${l.to}: unknown section "${end}"`, loc("module.yaml", ["map", "links", i])));
  });

  const tableRows = new Map<string, string>(); // row id -> page
  for (const [id, t] of Object.entries(tables)) for (const r of t.rows) tableRows.set(r.id, id);

  checkComments(c.module.comments ?? [], { kind: "map", sections: sectionIds }, (code, message, path = []) => out.push(diag(code, "module.yaml", message, loc("module.yaml", path))));

  const allBlocks = new Set<string>();
  const blocksById = new Map<string, Section["blocks"][number]>();
  for (const sec of Object.values(c.sections)) for (const b of sec.blocks) (allBlocks.add(b.id), blocksById.set(b.id, b));
  // Written definitions (not reuses), in module order: to spot duplicates and redefined terms.
  const definitionsSeen: { id: string; term: string; text: string }[] = [];
  const seen = new Map<string, string>();
  // Sections written but not read (faulty file): their blocks cannot be checked as targets.
  const unread = c.module.sections.filter((s) => s.state === "written" && !c.sections[s.id]).map((s) => s.id);
  const inUnread = (target: string) => unread.some((id) => new RegExp(`^${id}[.\\d]`).test(target));

  for (const [secId, sec] of Object.entries(c.sections)) {
    const f = c.module.sections.find((s) => s.id === secId)?.file ?? `${secId}.yaml`;
    const here = new Map(sec.blocks.map((b) => [b.id, b]));
    if (!sec.section.code.length) out.push(diag("SECTION_WITHOUT_CODE", f, `section ${secId} without a link to the code`, loc(f, ["section"])));

    checkComments(sec.section.comments, { kind: "section", blocks: new Set(sec.blocks.map((b) => b.id)) }, (code, message, path = []) =>
      out.push(diag(code, f, message, loc(f, ["section", ...path]))), ["comments"]);
    sec.blocks.forEach((b, i) => {
      const at = (code: string, message: string, path: (string | number)[] = [], key?: string) =>
        out.push(diag(code, f, message, { ref: b.id, ...loc(f, ["blocks", i, ...path], key) }));

      if (seen.has(b.id)) at("DUPLICATE_ID", `id ${b.id} already taken (section ${seen.get(b.id)})`, ["id"]);
      else seen.set(b.id, secId);
      if (sectionIds.has(b.id)) at("ID_IS_SECTION_NAME", `id identical to a section name`, ["id"]);
      if (!new RegExp(`^${secId}[.\\d]`).test(b.id)) at("ID_OUTSIDE_SECTION", `the id must start with "${secId}" followed by a dot or a digit`, ["id"]);
      if (!b.text.trim() && !b.shown?.trim() && !(b.type === "next" && b.target) && !(b.type === "definition" && b.reuses)) at("BLOCK_WITHOUT_TEXT", "block without text");

      // Heaviness
      const tech = technicalName(b.text);
      if (tech) at("TECHNICAL_NAME_IN_TEXT", `technical name in the text: ${tech}`, ["text"]);
      if (b.type === "definition") {
        const n = countWords(b.text);
        if (n > MAX_WORDS_DEFINITION) at("DEFINITION_TOO_LONG", `definition of ${n} words (${MAX_WORDS_DEFINITION} at most, values excluded)`, ["text"]);
      } else {
        const n = countWords(`${b.text} ${b.shown ?? ""}`);
        if (n > MAX_WORDS_BLOCK) at("BLOCK_TOO_LONG", `block of ${n} words (${MAX_WORDS_BLOCK} at most)`, ["text"]);
      }

      // A reference to a block of the same section is drawn ("to" arrow), not written.
      const linked = new Set([...b.to.map((l) => l.block), b.defines, b.target, b.id]);
      for (const [field, val] of [["text", b.text], ["shown", b.shown ?? ""]] as const)
        for (const cited of here.keys())
          if (!linked.has(cited) && new RegExp(`(^|[^\\w.])${cited.replace(/\./g, "\\.")}(?![\\w]|\\.\\w)`).test(val))
            at("ID_CITED_WITHOUT_LINK", `the ${field} cites ${cited} without an arrow to it`, [field]);

      if (QUOTES.test(b.text)) at("QUOTES_IN_TEXT", "quotes in the text", ["text"]);
      if (b.shown !== undefined && QUOTES.test(b.shown)) at("QUOTES_IN_SHOWN", "quotes in \"shown\"", ["shown"]);
      if (b.type === "stop" && !b.shown?.trim()) at("STOP_WITHOUT_SHOWN", "a STOP must say what the user reads (field \"shown\")");
      if (b.shown !== undefined && (b.type === "question" || b.type === "definition" || b.type === "when"))
        at("SHOWN_NOT_ALLOWED", `"shown" on a block of type ${b.type}`, ["shown"]);

      b.to.forEach((l, j) => {
        if (!here.has(l.block)) at("ARROW_TO_MISSING", `arrow to "${l.block}", not in section ${secId}`, ["to", j]);
        if (b.type === "question" && !l.answer?.trim()) at("ANSWER_MISSING", `arrow to ${l.block} without an answer`, ["to", j]);
      });
      if (b.type === "question" && b.to.length === 0) at("QUESTION_WITHOUT_EXIT", "QUESTION without an outgoing arrow");

      if (b.type === "definition") {
        if (!b.defines) at("DEFINITION_NOT_ATTACHED", "DEFINITION not attached (field \"defines\" missing)");
        else if (!here.has(b.defines)) at("DEFINITION_ORPHAN", `DEFINITION attached to "${b.defines}", not in section ${secId}`, ["defines"]);
        else if (here.get(b.defines)!.type === "definition") at("DEFINITION_ON_DEFINITION", "DEFINITION attached to another definition", ["defines"]);
        if (b.to.length) at("DEFINITION_WITH_ARROW", "a DEFINITION has no arrow", ["to"]);
        if (b.reuses) {
          const o = blocksById.get(b.reuses);
          if (!o || o.type !== "definition" || o.reuses) at("UNKNOWN_REUSE", `"reuses" points to ${b.reuses}, which is not a written definition`, ["reuses"]);
        } else {
          if (!b.term?.trim()) at("DEFINITION_WITHOUT_TERM", "DEFINITION without \"term\"");
          const term = normalize(b.term ?? "").join(" ");
          const same = term && definitionsSeen.find((d) => d.term === term);
          if (same) at("TERM_DEFINED_TWICE", `"${b.term}" is already defined in ${same.id}`, ["term"]);
          else {
            const dup = definitionsSeen.find((d) => nearlyIdentical(d.text, b.text));
            if (dup) at("DUPLICATE_DEFINITIONS", `definition nearly identical to ${dup.id}`, ["text"]);
          }
          definitionsSeen.push({ id: b.id, term, text: b.text });
        }
      } else if (b.defines) at("DEFINES_OUTSIDE_DEFINITION", "\"defines\" on a block that is not a DEFINITION", ["defines"]);
      if (b.type !== "definition" && (b.reuses || b.values.length)) at("VALUES_OUTSIDE_DEFINITION", "\"values\" or \"reuses\" on a block that is not a DEFINITION", [b.reuses ? "reuses" : "values"]);

      checkComments(b.comments, { kind: "block", to: new Set(b.to.map((l) => l.block)) }, at);
      // a decision rewrites the rule: a choice settled by the owner leaves the block "decided"
      b.comments.forEach((x, j) => {
        if (x.author === "agent" && x.awaits === "choice" && x.replies.some((r) => r.author === "owner") && b.status !== "decided")
          at("DECISION_NOT_APPLIED", "choice settled by the owner, but the block was not rewritten (\"status: decided\" missing)", ["comments", j]);
      });
      b.see.forEach((v, j) => {
        if (!v.includes(":") && !tableRows.has(v)) at("UNKNOWN_SEE", `"see" cites ${v}, which is not a table row of the module`, ["see", j]);
      });

      if (b.type === "when" && !b.pace) at("PACE_MISSING", "WHEN without a pace");
      if (b.type !== "when" && b.pace) at("PACE_OUTSIDE_WHEN", "\"pace\" on a block that is not a WHEN", ["pace"]);
      if (b.type !== "when" && b.trigger !== undefined) at("TRIGGER_OUTSIDE_WHEN", "\"trigger\" on a block that is not a WHEN", ["trigger"]);

      if (b.type === "next") {
        if (!b.target) at("NEXT_WITHOUT_TARGET", "NEXT without a target (field \"target\")");
        else if (b.target === secId || here.has(b.target)) at("NEXT_SAME_SECTION", `NEXT to ${b.target}, in its own section`, ["target"]);
        else if (!sectionIds.has(b.target) && !allBlocks.has(b.target) && !inUnread(b.target)) at("NEXT_TARGET_MISSING", `NEXT to "${b.target}", neither a section nor an existing block`, ["target"]);
      } else if (b.target) at("TARGET_OUTSIDE_NEXT", "\"target\" on a block that is not a NEXT", ["target"]);
    });
  }

  for (const [secId, t] of Object.entries(tables)) {
    const f = c.module.sections.find((s) => s.id === secId)?.file ?? `${secId}.yaml`;
    const columns = new Set<string>();
    t.columns.forEach((col, i) => {
      if (columns.has(col.id)) out.push(diag("TABLE_DUPLICATE_COLUMN", f, `column "${col.id}" declared twice`, loc(f, ["columns", i])));
      columns.add(col.id);
    });
    checkComments(t.table.comments, { kind: "table" }, (code, message, path = []) => out.push(diag(code, f, message, loc(f, ["table", ...path]))));
    t.rows.forEach((r, i) => {
      const at = (code: string, message: string, path: (string | number)[] = [], key?: string) =>
        out.push(diag(code, f, message, { ref: r.id, ...loc(f, ["rows", i, ...path], key) }));
      if (seen.has(r.id)) at("DUPLICATE_ID", `id ${r.id} already taken (section ${seen.get(r.id)})`, ["id"]);
      else seen.set(r.id, secId);
      if (sectionIds.has(r.id)) at("ID_IS_SECTION_NAME", `id identical to a section name`, ["id"]);
      if (!new RegExp(`^${secId}[.\\d]`).test(r.id)) at("ID_OUTSIDE_SECTION", `the id must start with "${secId}" followed by a dot or a digit`, ["id"]);
      for (const k of Object.keys(r.cells)) if (!columns.has(k)) at("TABLE_UNKNOWN_COLUMN", `cell "${k}": no column with this name`, ["cells"], k);
      if (!Object.values(r.cells).some((v) => v.trim())) at("TABLE_EMPTY_ROW", "row without any filled cell", ["cells"]);
      checkComments(r.comments, { kind: "row" }, at);
    });
  }
  return out;
}
