import { useEffect, useState } from "react";
import { PACES, type Block, type LoadedSketch, type CodeLink, type Section, STATUS_LABELS, statusOf } from "../src/format/schema.ts";
import { write, useWrite, type WriteResult } from "./writing.ts";
import { Shape } from "./Shape.tsx";
import { TYPES } from "./types.ts";
import { go, goSee } from "./route.ts";
import { ValuesTable } from "./Nodes.tsx";
import type { DisplayedBlock } from "../src/format/reuses.ts";

export const PANEL_WIDTH = 380;

const lineRange = (l?: string) => l?.replace(/-/g, "–");
const fileName = (f: string) => f.split("/").pop()!;

/** Table row cited by its id ("see" field): page and row, or nothing if unknown. */
export function findRow(c: LoadedSketch, ref: string) {
  for (const [id, t] of Object.entries(c.tables ?? {})) {
    const l = t.rows.find((x) => x.id === ref);
    if (l) return { section: id, row: l, table: t };
  }
  return undefined;
}

export function shortLink(l: CodeLink) {
  return [fileName(l.file), l.symbol, lineRange(l.lines)].filter(Boolean).join(" · ");
}

export function Code({ l }: { l: CodeLink }) {
  const folder = l.file.includes("/") ? l.file.slice(0, l.file.lastIndexOf("/") + 1) : "";
  return (
    <div className="code">
      <div className="code-file">{fileName(l.file)}</div>
      {folder && <div className="code-folder">{folder}</div>}
      <div className="code-lines">
        {l.lines && <>lines {lineRange(l.lines)}</>}
        {l.lines && l.symbol && " · "}
        {l.symbol}
      </div>
    </div>
  );
}

const titleOf = (c: LoadedSketch, id: string) => c.module.sections.find((s) => s.id === id)?.title;

export function Panel({ block, sec, c, close }: { block: Block; sec: Section; c: LoadedSketch; close: () => void }) {
  const t = TYPES[block.type];
  const defs = sec.blocks.filter((b) => b.type === "definition" && b.defines === block.id);
  const secId = sec.section.id;
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && close();
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, [close]);
  const targetSection = block.target && (c.module.sections.some((s) => s.id === block.target) ? block.target : Object.keys(c.sections).find((s) => c.sections[s].blocks.some((x) => x.id === block.target)));
  const reused = (block as DisplayedBlock).reusedFrom;

  return (
    <aside className="panel" style={{ width: PANEL_WIDTH }} aria-label={`Block ${block.id}`}>
      <button className="close" onClick={close} title="Close (Esc)">
        ×
      </button>
      <div className="p-ref">
        {block.id}
        <Copy text={block.id} />
      </div>
      <div className="p-type">
        <span className="p-icon">
          <Shape type={block.type} w={26} h={16} />
        </span>
        {t.label}
        {block.term && <> · {block.term}</>}
        {block.type === "when" && block.pace && <span className="p-pace"> · {PACES[block.pace].long}</span>}
      </div>
      {statusOf(block, sec, c.module) && (
        <div className={`p-status status-${statusOf(block, sec, c.module)}`}>{STATUS_LABELS[statusOf(block, sec, c.module)!].long}</div>
      )}
      <Texts block={block} secId={secId} />
      {block.see.length > 0 && (
        <>
          <h4>See in a table</h4>
          {block.see.map((v) => {
            const elsewhere = v.includes(":");
            const t = elsewhere ? undefined : findRow(c, v);
            const name = t && Object.values(t.row.cells)[0];
            return (
              <a key={v} className="p-goto p-see" href="#" onClick={(e) => (e.preventDefault(), goSee(v, t?.section))}>
                {v}
                {name ? ` · ${name}` : ""}
                {elsewhere ? " (other module)" : t ? ` (${t.table.table.title})` : " (not found)"} →
              </a>
            );
          })}
        </>
      )}
      {block.type === "next" && block.target && (
        <a className="p-goto" href="#" onClick={(e) => (e.preventDefault(), targetSection && go(targetSection, targetSection === block.target ? undefined : block.target))}>
          Go to {block.target} →
        </a>
      )}
      {reused && (
        <>
          <h4>Reused definition</h4>
          <div className="p-reuse">
            Written once in{" "}
            <a className="p-goto" href="#" onClick={(e) => (e.preventDefault(), go(reused.section, reused.ref))}>
              {reused.ref}
            </a>{" "}
            (section {reused.section}
            {titleOf(c, reused.section) ? ` · ${titleOf(c, reused.section)}` : ""}): edit it there.
          </div>
        </>
      )}
      {block.type === "definition" && block.defines && (
        <>
          <h4>Word used by</h4>
          <a className="p-goto" href="#" onClick={(e) => (e.preventDefault(), go(secId, block.defines))}>
            {block.defines}
          </a>
        </>
      )}
      {defs.length > 0 && (
        <>
          <h4>Definitions</h4>
          {defs.map((d) => (
            <button key={d.id} className="p-def" onClick={() => go(secId, d.id)}>
              <b>
                {d.id} · {d.term}
              </b>
              : {d.text}
              <ValuesTable values={d.values} />
            </button>
          ))}
        </>
      )}
      <h4>Code</h4>
      {block.type === "when" && block.trigger && (
        <div className="p-trigger">
          <span>triggered by</span> {block.trigger}
        </div>
      )}
      {block.code.length > 0 ? (
        block.code.map((l, i) => <Code key={i} l={l} />)
      ) : sec.section.code.length > 0 ? (
        <>
          {sec.section.code.map((l, i) => (
            <Code key={i} l={l} />
          ))}
          <div className="p-note">link of section {secId}, no link of the block's own yet</div>
        </>
      ) : (
        <div className="p-note">no link to the code</div>
      )}
    </aside>
  );
}

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = Object.assign(document.createElement("textarea"), { value: text });
      document.body.append(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 1200);
  };
  return (
    <button className="p-link p-copy" onClick={copy} title="Copy the id">
      {done ? "copied" : "copy"}
    </button>
  );
}

/** Message under a form: refused by the check, conflict, failure. */
function Message({ r }: { r: WriteResult | null }) {
  if (!r || r.ok) return null;
  return <div className={`p-message${r.conflict ? " conflict" : ""}`}>{r.message}</div>;
}

const FIELDS = { text: "Text", shown: "Read by the user", term: "Word" } as const;
type Field = keyof typeof FIELDS;

function Texts({ block, secId }: { block: Block; secId: string }) {
  const e = useWrite();
  const fields: Field[] = ["text"];
  if (block.shown !== undefined || block.type === "stop" || block.type === "action" || block.type === "next") fields.push("shown");
  if (block.type === "definition") fields.unshift("term");
  const [input, setInput] = useState<Partial<Record<Field, string>> | null>(null);
  const [r, setR] = useState<WriteResult | null>(null);
  const [sending, setSending] = useState(false);

  if (!input)
    return (
      <>
        {block.text && <div className="p-text">{block.text}</div>}
        {block.shown && (
          <>
            <h4>Read by the user</h4>
            <div className="p-shown">“{block.shown}”</div>
          </>
        )}
        {block.type === "definition" && <ValuesTable values={block.values} />}
        {e?.allowed && !(block as DisplayedBlock).reusedFrom && (
          <button className="p-link" onClick={() => (setR(null), setInput(Object.fromEntries(fields.map((c) => [c, block[c] ?? ""]))))}>
            edit
          </button>
        )}
      </>
    );
  const save = async () => {
    if (!e) return;
    const values = Object.fromEntries(fields.filter((c) => (input[c] ?? "") !== (block[c] ?? "")).map((c) => [c, input[c] ?? ""]));
    if (!Object.keys(values).length) return setInput(null);
    setSending(true);
    const res = await write(e, secId, { action: "text", ref: block.id, values });
    setSending(false);
    setR(res);
    if (res.ok) setInput(null);
  };
  return (
    <div className="p-edit">
      {fields.map((c) => (
        <label key={c}>
          <span>{FIELDS[c]}</span>
          <textarea value={input[c] ?? ""} rows={c === "term" ? 1 : 3} onChange={(ev) => setInput({ ...input, [c]: ev.target.value })} />
        </label>
      ))}
      <Message r={r} />
      <div className="p-actions">
        <button className="p-button" disabled={sending} onClick={save}>
          Save
        </button>
        <button className="p-link" onClick={() => (setInput(null), setR(null))}>
          cancel
        </button>
      </div>
    </div>
  );
}
