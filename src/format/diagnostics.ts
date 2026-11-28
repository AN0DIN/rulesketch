// Sketch diagnostics: one format for the command line, the server and the interface.
// Pure module (no Node, no React).

export type Severity = "error" | "warning";

export interface Diagnostic {
  code: string;
  severity: Severity;
  file: string; // relative to the sketch folder
  ref?: string; // id of the block concerned
  line?: number; // 1 = first line (given by the yaml library)
  column?: number;
  message: string;
  hint: string; // how to fix it
}

/** Catalogue: severity and fix hint for each code. `agent: true`: a warning that only concerns the agent's work
 * (code, writing, applying a decision): shown by `pnpm check`, not in the page banner. */
export const CODES: Record<string, { severity: Severity; hint: string; agent?: boolean }> = {
  YAML_UNREADABLE: { severity: "error", hint: "Fix the YAML syntax at the given line (indentation, colons, quotes)." },
  DUPLICATE_KEY: { severity: "error", hint: "Keep this key only once: the second one would silently overwrite the first." },
  UNKNOWN_KEY: { severity: "error", hint: "Key ignored by the tool: fix the typo or remove it (see src/format/schema.ts)." },
  UNKNOWN_TYPE: { severity: "error", hint: "Use one of the six types: when, question, action, stop, next, definition." },
  SCHEMA: { severity: "error", hint: "Fix the value according to the format (see src/format/schema.ts and the example examples/kitchen)." },
  FILE_MISSING: { severity: "error", hint: "Create the file, or set the section to \"state: planned\" in module.yaml." },
  FILE_NOT_DECLARED: { severity: "error", hint: "Declare the section in module.yaml, or remove this file from the sketch folder." },
  FILE_NAME_REFUSED: { severity: "error", hint: "Give a plain file name, without a folder (e.g. K1.yaml)." },
  SECTION_ID_MISMATCH: { severity: "error", hint: "Use the same id in section.id and in module.yaml." },
  DUPLICATE_SECTION: { severity: "error", hint: "Each section appears only once in module.yaml." },
  MAP_UNKNOWN_SECTION: { severity: "error", hint: "Fix the id, or declare the section in module.yaml." },
  LAYOUT_UNREADABLE: { severity: "error", hint: "Fix the JSON, or delete the file: the layout will be recomputed." },
  LAYOUT_UNKNOWN_ID: { severity: "error", hint: "Remove this entry or fix the id: it applies to no block." },
  DUPLICATE_ID: { severity: "error", hint: "Give each block of the module a unique id." },
  ID_OUTSIDE_SECTION: { severity: "error", hint: "Prefix the id with the section id (e.g. K1.4a in K1)." },
  ID_IS_SECTION_NAME: { severity: "error", hint: "Choose an id different from the section names." },
  BLOCK_WITHOUT_TEXT: { severity: "error", hint: "Write \"text\" (or \"shown\" for what the user reads)." },
  QUOTES_IN_TEXT: { severity: "error", hint: "Put what the user reads in \"shown\", without quotes: they are added when displayed." },
  QUOTES_IN_SHOWN: { severity: "error", hint: "Remove the quotes from \"shown\": they are added when displayed." },
  STOP_WITHOUT_SHOWN: { severity: "error", hint: "Add \"shown\": the exact text the user reads when blocked." },
  SHOWN_NOT_ALLOWED: { severity: "error", hint: "\"shown\" only goes on STOP, ACTION or NEXT." },
  ARROW_TO_MISSING: { severity: "error", hint: "Fix the arrow's id, or create the block in this section (for another section: a NEXT block)." },
  ANSWER_MISSING: { severity: "error", hint: "Add \"answer\" (e.g. yes / no) on every arrow leaving a QUESTION." },
  QUESTION_WITHOUT_EXIT: { severity: "error", hint: "Add at least one \"to\" arrow with its answer." },
  DEFINITION_NOT_ATTACHED: { severity: "error", hint: "Add \"defines\": the id of the block that uses the term." },
  DEFINITION_ORPHAN: { severity: "error", hint: "Fix \"defines\": it must point to a block of the same section." },
  DEFINITION_ON_DEFINITION: { severity: "error", hint: "Attach the definition to the block that uses the term, not to another definition." },
  DEFINITION_WITH_ARROW: { severity: "error", hint: "Remove \"to\": a definition is linked by \"defines\" only." },
  DEFINES_OUTSIDE_DEFINITION: { severity: "error", hint: "Remove \"defines\", or change the block to type definition." },
  DEFINITION_WITHOUT_TERM: { severity: "warning", hint: "Add \"term\": the defined word, shown in bold." },
  NEXT_WITHOUT_TARGET: { severity: "error", hint: "Add \"target\": a section (e.g. K2) or a block (e.g. K2.3)." },
  NEXT_TARGET_MISSING: { severity: "error", hint: "Fix \"target\": it must name a section of the module or an existing block." },
  ID_CITED_WITHOUT_LINK: { severity: "error", hint: "Within a section, a reference is drawn: add a \"to\" arrow to this block (a loop back too) and remove the id from the text." },
  NEXT_SAME_SECTION: { severity: "error", hint: "A NEXT only leads to another section: replace this block with a \"to\" arrow to the target block." },
  PACE_MISSING: { severity: "error", hint: "Add \"pace\": continuous (continuously), event (once, when an event happens), scheduled (at a set time or interval) or entry (entered from another section)." },
  UNKNOWN_PACE: { severity: "error", hint: "Choose a pace among: continuous, event, scheduled, entry." },
  PACE_OUTSIDE_WHEN: { severity: "error", hint: "The pace only goes on a WHEN block: remove it, or change the block to type when." },
  TRIGGER_OUTSIDE_WHEN: { severity: "error", hint: "The trigger only goes on a WHEN block: remove it, or put it in the block's \"code\" link." },
  TARGET_OUTSIDE_NEXT: { severity: "error", hint: "Remove \"target\", or change the block to type next." },
  BLOCK_TOO_LONG: { severity: "warning", hint: "Say the essentials in 18 words at most: one block = one idea. Details go in a DEFINITION, numbers in its \"values\"." },
  DEFINITION_TOO_LONG: { severity: "warning", hint: "Cut the sentence to 30 words at most: move numbers to \"values\" (name, value, effect), split it in two definitions if it defines two terms." },
  TECHNICAL_NAME_IN_TEXT: { severity: "warning", hint: "Write for a reader who does not code: the code name goes in \"trigger\" (WHEN block) or in \"code\" (file, symbol)." },
  DUPLICATE_DEFINITIONS: { severity: "warning", hint: "Write the definition once and reuse it: replace the copy with \"reuses: <id of the original>\"." },
  TERM_DEFINED_TWICE: { severity: "warning", hint: "One term, one definition: keep the original and replace the other with \"reuses: <id of the original>\" (or use another term if the meaning differs)." },
  SUMMARY_TOO_LONG: { severity: "warning", hint: "Sum up the section in one sentence of 15 words at most: it is what people read first on the map." },
  UNKNOWN_REUSE: { severity: "error", hint: "\"reuses\" must point to the id of a written DEFINITION (not another reuse), in any section." },
  VALUES_OUTSIDE_DEFINITION: { severity: "error", hint: "\"values\" and \"reuses\" only go on a DEFINITION: remove them, or change the block to type definition." },
  COMMENT_ANCHOR_NOT_ALLOWED: { severity: "error", hint: "\"arrow\" only goes on a block comment; \"near\" on a free comment (section or map); \"on\" on a map comment." },
  COMMENT_UNKNOWN_ANCHOR: { severity: "error", hint: "Fix the anchor id: a block of the section (near), an arrow of the block (arrow), a section of the module (on, or near on the map)." },
  COMMENT_WITHOUT_ANCHOR: { severity: "error", hint: "A free comment says what it is near: \"near: <id of the nearest block>\" (on the map: \"on: <section>\" or \"near: <section>\")." },
  COMMENT_WITHOUT_POSITION: { severity: "warning", hint: "Add \"at: { dx, dy }\" (px from the anchor's top-left corner); without it, the pin sits at the anchor's corner." },
  OPEN_QUESTION_IN_TEXT: { severity: "warning", hint: "Remove \"To decide:\" and say what is expected with \"awaits: choice\" (or information, opinion)." },
  REUSE_OTHER_WORD: { severity: "error", hint: "A reuse is shown exactly like the original: remove its own term, text and values, or write a definition of its own if the meaning differs." },
  MEMO_DISAGREES: { severity: "warning", agent: true, hint: "One of the two is wrong. Ask the owner which is right (agent comment, awaits: choice), then align both." },
  DECISION_NOT_APPLIED: { severity: "warning", agent: true, hint: "Rewrite the block text according to the owner's reply, then set \"status: decided\" on the block (once coded: \"status: in_code\" and the comment resolved). If the decision affects other blocks, align them too (\"status: provisional\" and a comment \"awaits: opinion\")." },
  COMMENT_EMPTY: { severity: "error", hint: "Write the comment in \"text\"." },
  COMMENT_AGENT_FIELD: { severity: "error", hint: "An owner comment only has \"text\"; \"awaits\", \"observed\", \"problem\", \"question\", \"options\" are for the agent." },
  COMMENT_WITHOUT_AWAITS: { severity: "error", hint: "Say what is expected from the owner: \"awaits: choice\" (2 or 3 options), \"information\" (an intent is missing), \"opinion\", or \"nothing\" (just a note)." },
  COMMENT_AGENT_TEXT: { severity: "warning", agent: true, hint: "Split into \"observed\" (what the product does, with a real example), \"problem\" (why it is a problem), \"question\" (answered in a few words)." },
  COMMENT_INCOMPLETE: { severity: "warning", agent: true, hint: "\"observed\": what the product does today, with an example the user lives through; \"problem\": why it is a problem; \"question\": the request (except \"awaits: nothing\")." },
  COMMENT_QUESTION: { severity: "warning", agent: true, hint: "Write the request as a real question, ending with \"?\"." },
  COMMENT_OPTIONS: { severity: "error", hint: "\"options\" only for \"awaits: choice\": 2 or 3 options, keys A, B, C in order, one of them with \"keep: true\" (leave as is)." },
  COMMENT_WITHOUT_STATUS_QUO: { severity: "warning", agent: true, hint: "Mark exactly one option \"keep: true\": the one that leaves things as they are. Its text says what stays, in the sketch's language, without a \"Leave as is\" prefix (the tool adds the label)." },
  COMMENT_KEEP_WITH_RULE: { severity: "warning", agent: true, hint: "Remove \"rule\" from the \"keep: true\" option: choosing it keeps the block text." },
  COMMENT_WITHOUT_RECOMMENDATION: { severity: "warning", agent: true, hint: "Mark \"recommended: true\" on the option the agent advises, only one." },
  COMMENT_TOO_LONG: { severity: "warning", agent: true, hint: "Short sentences: observed and problem 35 words, question 25, option 20 at most." },
  COMMENT_TECHNICAL: { severity: "warning", agent: true, hint: "Plain language, no code, file or identifier names: say what the user sees." },
  SECTION_WITHOUT_CODE: { severity: "warning", agent: true, hint: "Add section.code (file, symbol, lines) to link the section to the code." },
};

export function diag(code: string, file: string, message: string, extra: Partial<Diagnostic> = {}): Diagnostic {
  const c = CODES[code] ?? { severity: "error" as const, hint: "" };
  return { code, severity: c.severity, file, message, hint: c.hint, ...extra };
}

/** Diagnostics shown to the owner in the page: everything except "agent" warnings. */
export const forPage = (d: Diagnostic[]) => d.filter((x) => x.severity === "error" || !CODES[x.code]?.agent);
export const countErrors = (d: Diagnostic[]) => d.filter((x) => x.severity === "error").length;

/** "K1.yaml:42 › K1.3" */
export function position(d: Diagnostic): string {
  return `${d.file}${d.line ? `:${d.line}` : ""}${d.ref ? ` › ${d.ref}` : ""}`;
}

/** Closing sentence that says what to do next (writing rule: every output says what to do next). */
export function nextStep(d: Diagnostic[], folder: string): string {
  const e = countErrors(d), w = d.length - e;
  const pl = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;
  if (e) return `${pl(e, "error")}${w ? `, ${pl(w, "warning")}` : ""}. Next: fix the errors in the files shown, then run "pnpm check ${folder}" again.`;
  if (w) return `Valid, with ${pl(w, "warning")}. Next: "pnpm dev ${folder}" to see the sketch; the warnings can wait.`;
  return `Valid. Next: "pnpm dev ${folder}" to see the sketch.`;
}
