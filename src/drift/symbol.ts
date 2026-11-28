// Find a symbol in a code file, without a language parser. Pure module.
//
// Why not a plain search for the name: in a file, “startTimer” may first appear
// on line 124 (a call, `if (t.timer == null) startTimer(t);`) and then on line 182 (the definition).
// The first occurrence is therefore not the right one. Minimal rule used:
//   1. comments and string contents are masked (braces inside them do not count);
//   2. a DEFINITION is an occurrence of the name
//      - preceded by a word that is not a statement keyword (return type, `function`, `def`…),
//        or by a line start, `>`, `]`, `*`, `&`; never by a `.` (member call);
//      - and followed, after its parentheses, by a `{` or a `=>` before any `;` (a call ends with `;`, `)` or `,`);
//      or else `class|struct|interface|enum|record|… Name`, or a property/field `Type Name { … }` / `Type Name = …;`,
//      or `const|let|var Name =`;
//   3. its span goes up to the matching closing brace, or up to the `;` for a short form;
//   4. `Class.Member` looks for Member within the span of Class.
// Python (.py): `def Name` / `class Name`, span by indentation.
// Known limits: overloads (several definitions → “ambiguous”), macros, generated code,
// nested raw strings, brace-less languages other than Python.
import { createHash } from "node:crypto";

export interface Span {
  start: number; // line, from 1
  end: number;
  text: string; // exact text of the symbol (lines start..end)
}
export type LookupResult =
  | { found: true; span: Span }
  | { found: false; reason: "missing" }
  | { found: false; reason: "ambiguous"; lines: number[] };

const KEYWORDS = new Set(
  "return new await throw if while for foreach switch case else yield in of typeof nameof sizeof not and or is as using lock catch when goto do delete void".split(" "),
);
// `void` is a return type in C#/Java/C, but an operator in JS (`void f()`), hence this removal:
KEYWORDS.delete("void");
const ESCAPE = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Replaces comments (and, if `strings`, string contents) with spaces; keeps line breaks. */
export function mask(text: string, python: boolean, strings: boolean): string {
  const out = text.split("");
  const blank = (i: number) => { if (out[i] !== "\n") out[i] = " "; };
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i], d = text[i + 1];
    if (!python && c === "/" && d === "/") { while (i < n && text[i] !== "\n") blank(i++); continue; }
    if (!python && c === "/" && d === "*") { blank(i++); blank(i++); while (i < n && !(text[i] === "*" && text[i + 1] === "/")) blank(i++); if (i < n) { blank(i++); blank(i++); } continue; }
    if (python && c === "#") { while (i < n && text[i] !== "\n") blank(i++); continue; }
    if (c === '"' || c === "'" || c === "`") {
      const triple = python && text.startsWith(c.repeat(3), i);
      const verbatim = !python && c === '"' && (text[i - 1] === "@" || (text[i - 1] === "$" && text[i - 2] === "@"));
      const end = triple ? c.repeat(3) : c;
      i += end.length;
      while (i < n) {
        if (!verbatim && text[i] === "\\") { if (strings) { blank(i); blank(i + 1); } i += 2; continue; }
        if (verbatim && text[i] === '"' && text[i + 1] === '"') { if (strings) { blank(i); blank(i + 1); } i += 2; continue; }
        if (text.startsWith(end, i)) { i += end.length; break; }
        if (!triple && c !== "`" && text[i] === "\n" && !verbatim) break; // unclosed string: stop at the line end
        if (strings) blank(i);
        i++;
      }
      continue;
    }
    i++;
  }
  return out.join("");
}

const lineOf = (text: string, index: number) => text.slice(0, index).split("\n").length;

/** End (exclusive index) of the form starting at `from`: matching brace or depth-0 `;`. */
function endOfForm(sq: string, from: number): number | null {
  let depth = 0;
  for (let i = from; i < sq.length; i++) {
    const c = sq[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") { depth--; if (depth < 0) return null; }
    else if (c === ";" && depth === 0) return i + 1;
    else if (c === "{" && depth === 0) {
      let p = 0;
      for (let j = i; j < sq.length; j++) {
        if (sq[j] === "{") p++;
        else if (sq[j] === "}" && --p === 0) {
          // Property with an initial value: `{ get; set; } = 6 * 60;`
          const rest = /^\s*=(?!>)[^;]*;/.exec(sq.slice(j + 1));
          return rest ? j + 1 + rest[0].length : j + 1;
        }
      }
      return null;
    }
  }
  return null;
}

/** After the parentheses: a `{` or a `=>` before any `;` ⇒ definition. */
function followedByBody(sq: string, opening: number): boolean {
  let depth = 0, i = opening;
  for (; i < sq.length; i++) {
    if (sq[i] === "(") depth++;
    else if (sq[i] === ")" && --depth === 0) break;
  }
  for (i++, depth = 0; i < sq.length; i++) {
    const c = sq[i];
    if (c === "(" || c === "[" || c === "<") depth++;
    else if (c === ")" || c === "]" || (c === ">" && sq[i - 1] !== "=" && sq[i - 1] !== "-")) { if (--depth < 0) return false; }
    else if (depth === 0) {
      if (c === "{") return true;
      if (c === "=" && sq[i + 1] === ">") return true;
      if (c === ";" || c === "," || c === "}") return false;
      if (c === "=" ) return false;
    }
  }
  return false;
}

function acceptedBefore(sq: string, index: number): boolean {
  const before = sq.slice(Math.max(0, index - 200), index);
  const word = /([A-Za-z_$][\w$]*)\s*$/.exec(before);
  if (word) return !KEYWORDS.has(word[1]);
  const ch = /(\S)\s*$/.exec(before);
  if (!ch) return true; // start of file
  if (/^\s*$/.test(before.slice(before.lastIndexOf("\n") + 1))) return true; // start of line
  return ">]*&?".includes(ch[1]);
}

/** Starts (index) of the definitions of `name` in `sq`, between `from` and `to`. */
function definitions(sq: string, name: string, from: number, to: number, python: boolean): number[] {
  const zone = sq.slice(0, to);
  const res: number[] = [];
  const add = (re: RegExp, test: (m: RegExpExecArray) => boolean) => {
    re.lastIndex = from;
    for (let m; (m = re.exec(zone)); ) if (test(m)) res.push(m.index);
  };
  const N = ESCAPE(name);
  if (python) {
    add(new RegExp(`^[ \\t]*(?:async[ \\t]+)?(?:def|class)[ \\t]+${N}\\b`, "gm"), () => true);
    return res;
  }
  add(new RegExp(`\\b(?:class|struct|interface|enum|record|trait|impl|object|namespace|module|type)\\s+${N}\\b`, "g"), () => true);
  if (res.length) return res; // a type and its constructors share the name: the type wins
  add(new RegExp(`\\b(?:const|let|var|val)\\s+${N}\\s*(?::[^=;]+)?=(?!=)`, "g"), () => true);
  add(new RegExp(`(?<![\\w.$])${N}\\s*(?:<[^;{}()]*>)?\\s*\\(`, "g"), (m) => acceptedBefore(sq, m.index) && followedByBody(sq, m.index + m[0].length - 1));
  // Property or field: `Type Name { get; }`, `Type Name => …;`, `Type Name = …;` (preceded by a word that is not a keyword).
  add(new RegExp(`(?<![\\w.$])${N}\\s*(?:\\{|=>|=(?!=))`, "g"), (m) => {
    const word = /([A-Za-z_$][\w$<>\[\]?]*)\s+$/.exec(sq.slice(Math.max(0, m.index - 200), m.index));
    return !!word && !KEYWORDS.has(word[1]) && !/^(const|let|var|val|class|struct|interface|enum|record|trait|impl|object|namespace|module|type)$/.test(word[1]);
  });
  return [...new Set(res)].sort((x, y) => x - y);
}

function spanOf(text: string, sq: string, start: number, python: boolean): { from: number; to: number } | null {
  const lines = text.split("\n");
  const lStart = lineOf(text, start);
  if (python) {
    const indent = /^[ \t]*/.exec(lines[lStart - 1])![0].length;
    let end = lStart;
    for (let l = lStart + 1; l <= lines.length; l++) {
      const raw = lines[l - 1];
      if (!raw.trim()) continue;
      if (/^[ \t]*/.exec(raw)![0].length <= indent) break;
      end = l;
    }
    return { from: lStart, to: end };
  }
  const f = endOfForm(sq, start);
  return f === null ? null : { from: lStart, to: lineOf(text, f - 1) };
}

/** Looks for `symbol` (“Name” or “Class.Name”) in the text of a file. */
export function findSymbol(text: string, symbol: string, file = ""): LookupResult {
  const python = /\.py$/i.test(file);
  const sq = mask(text, python, true);
  const parts = symbol.split(".").map((s) => s.trim()).filter(Boolean);
  let from = 0, to = sq.length;
  for (let k = 0; k < parts.length; k++) {
    const defs = definitions(sq, parts[k], from, to, python);
    if (defs.length === 0) return { found: false, reason: "missing" };
    if (defs.length > 1) return { found: false, reason: "ambiguous", lines: defs.map((x) => lineOf(text, x)) };
    const e = spanOf(text, sq, defs[0], python);
    if (!e) return { found: false, reason: "missing" };
    if (k === parts.length - 1) {
      const t = text.split("\n").slice(e.from - 1, e.to).join("\n");
      return { found: true, span: { start: e.from, end: e.to, text: t } };
    }
    const f = python ? text.split("\n").slice(0, e.to).join("\n").length : endOfForm(sq, defs[0]);
    to = f ?? sq.length;
    from = defs[0] + parts[k].length;
  }
  return { found: false, reason: "missing" };
}

/** Fingerprint: 8 hex characters of the SHA-256 of the text without comments, spaces collapsed. */
export function fingerprint(symbolText: string, file = ""): string {
  const python = /\.py$/i.test(file);
  const clean = mask(symbolText, python, false).replace(/\s+/g, " ").trim();
  return createHash("sha256").update(clean).digest("hex").slice(0, 8);
}
