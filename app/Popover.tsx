// Small window opened by a click on a block. It does not repeat the block: it gives what the canvas cannot show,
// the rule's history, what else it touches, and the actions (comment, edit, copy for the agent).
import { useEffect, useState } from "react";
import { useViewport } from "@xyflow/react";
import type { Block, LoadedSketch, Section } from "../src/format/schema.ts";
import type { DisplayedBlock } from "../src/format/reuses.ts";
import { agentReference, historyOf, reachOf } from "../src/format/rule.ts";
import { write, useWrite, type WriteResult } from "./writing.ts";
import { go } from "./route.ts";

export const POPOVER_WIDTH = 320;

export function Popover({ block, sec, c, box, comment, close }: { block: Block; sec: Section; c: LoadedSketch; box: { x: number; y: number; w: number; h: number }; comment: () => void; close: () => void }) {
  const v = useViewport();
  const e = useWrite();
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const f = (ev: KeyboardEvent) => ev.key === "Escape" && close();
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, [close]);
  const history = historyOf(block), reach = reachOf(c, sec.section.id, block);
  // to the right of the block, or to its left when there is no room
  const right = (box.x + box.w) * v.zoom + v.x + 14;
  const room = typeof window !== "undefined" ? window.innerWidth - 200 : 1200;
  const left = right + POPOVER_WIDTH > room ? box.x * v.zoom + v.x - POPOVER_WIDTH - 14 : right;
  const copy = async () => {
    const text = agentReference(block, sec);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = Object.assign(document.createElement("textarea"), { value: text });
      document.body.append(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };
  const canEdit = e?.allowed && !(block as DisplayedBlock).reusedFrom && block.type !== "next";

  return (
    <div className="popover" style={{ left: Math.max(8, left), top: Math.max(8, box.y * v.zoom + v.y), width: POPOVER_WIDTH }} role="dialog" aria-label={`Rule ${block.id}`} onClick={(ev) => ev.stopPropagation()}>
      {e?.allowed && (
        <button className="pop-row pop-action" onClick={comment}>
          <span className="pop-k">Comment</span>
          <span className="pop-v">on this rule</span>
        </button>
      )}
      {history.length > 0 && (
        <div className="pop-row">
          <span className="pop-k">History ({history.length})</span>
          <span className="pop-v">
            {history.map((h, i) => (
              <span key={i} className="pop-line">
                {h.date && <span className="pop-date">{h.date} · </span>}
                {h.text}
              </span>
            ))}
          </span>
        </div>
      )}
      {reach.length > 0 && (
        <div className="pop-row">
          <span className="pop-k">Also affects</span>
          <span className="pop-v">
            {reach.map((r, i) => (
              <a key={i} className="pop-line pop-goto" href="#" onClick={(ev) => (ev.preventDefault(), go(r.section, r.ref))}>
                {r.text} →
              </a>
            ))}
          </span>
        </div>
      )}
      {canEdit &&
        (editing ? (
          <div className="pop-row">
            <EditText block={block} secId={sec.section.id} done={() => setEditing(false)} />
          </div>
        ) : (
          <button className="pop-row pop-action" onClick={() => setEditing(true)}>
            <span className="pop-k">Edit text</span>
            <span className="pop-v">marks the rule decided; the agent aligns the rest</span>
          </button>
        ))}
      <button className="pop-row pop-action" onClick={copy} title={agentReference(block, sec)}>
        <span className="pop-k">{copied ? "Copied" : "Copy for the agent"}</span>
        <span className="pop-v pop-small">{block.id}, with its links to the code</span>
      </button>
    </div>
  );
}

const FIELDS = { text: "Text", shown: "Read by the user", term: "Word" } as const;
type Field = keyof typeof FIELDS;

function EditText({ block, secId, done }: { block: Block; secId: string; done: () => void }) {
  const e = useWrite();
  const fields: Field[] = ["text"];
  if (block.shown !== undefined || block.type === "stop" || block.type === "action") fields.push("shown");
  if (block.type === "definition") fields.unshift("term");
  const [input, setInput] = useState<Partial<Record<Field, string>>>(() => Object.fromEntries(fields.map((f) => [f, block[f] ?? ""])));
  const [r, setR] = useState<WriteResult | null>(null);
  const [sending, setSending] = useState(false);
  const save = async () => {
    if (!e) return;
    const values = Object.fromEntries(fields.filter((f) => (input[f] ?? "") !== (block[f] ?? "")).map((f) => [f, input[f] ?? ""]));
    if (!Object.keys(values).length) return done();
    setSending(true);
    const res = await write(e, secId, { action: "text", ref: block.id, values });
    setSending(false);
    setR(res);
    if (res.ok) done();
  };
  return (
    <div className="pop-edit">
      {fields.map((f) => (
        <label key={f}>
          <span>{FIELDS[f]}</span>
          <textarea value={input[f] ?? ""} rows={f === "term" ? 1 : 3} onChange={(ev) => setInput({ ...input, [f]: ev.target.value })} />
        </label>
      ))}
      {r && !r.ok && <div className={`p-message${r.conflict ? " conflict" : ""}`}>{r.message}</div>}
      <div className="p-actions">
        <button className="p-button" disabled={sending} onClick={save}>
          Save
        </button>
        <button className="p-link" onClick={done}>
          cancel
        </button>
      </div>
    </div>
  );
}
