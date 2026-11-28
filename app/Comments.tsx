// Figma-style comments: pins placed on the sketch, thread in a small window.
// A single mechanism (format: `comments`, src/format/schema.ts) for remarks, agent questions and decisions.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useViewport } from "@xyflow/react";
import { AWAIT_LABELS, awaitsReply, commentSummary, type Comment, type PlacedComment } from "../src/format/schema.ts";
import { write, type WriteState, type WriteResult } from "./writing.ts";
import { withThread } from "./route.ts";

export const AUTHOR_NAMES = { owner: "Owner", agent: "Agent" } as const;

/** Label for where a comment is, for lists: "K1.3", "arrow K1.3 → K1.4", "free, near K1.3". */
export function placeOf(p: PlacedComment): string {
  if (p.kind === "map") return p.c.on ? `map · section ${p.c.on}` : `map · free, near ${p.c.near}`;
  if (!p.ref) return `${p.section} · free, near ${p.c.near}`;
  return p.c.arrow ? `arrow ${p.ref} → ${p.c.arrow}` : p.ref;
}

/** What the comment awaits, in plain words ("Choice needed"…), or nothing for an owner comment. */
export const awaitsLabel = (c: Comment) => (c.author === "agent" && c.awaits ? AWAIT_LABELS[c.awaits].label : undefined);

/** Pin: for the agent, what it awaits in one word (Choice, Info, Opinion; "i" for a plain notice);
 * for the owner, "O". Bright while a reply is awaited; faded once resolved (a resolved comment is only shown when the "resolved" box is ticked). */
export function Pin({ p, active, onClick }: { p: PlacedComment; active?: boolean; onClick?: () => void }) {
  const waiting = awaitsReply(p.c);
  const kind = p.c.author === "agent" ? p.c.awaits ?? "nothing" : "owner";
  const word = p.c.author === "agent" ? AWAIT_LABELS[p.c.awaits ?? "nothing"].short : "O";
  const cls = `pin ${p.c.author} awaits-${kind}${waiting ? " waiting" : ""}${word.length > 1 ? " large" : ""}${p.c.resolved ? " resolved" : ""}${active ? " active" : ""}`;
  const label = awaitsLabel(p.c);
  return (
    <button className={cls} title={`${AUTHOR_NAMES[p.c.author]}${label ? ` · ${label}` : ""}: ${commentSummary(p.c)}`} onClick={(e) => (e.stopPropagation(), onClick?.())}>
      {p.c.resolved ? "✓" : word}
      {p.c.replies.length > 0 && <span className="pin-n">{p.c.replies.length}</span>}
    </button>
  );
}

function Message({ r }: { r: WriteResult | null }) {
  if (!r || r.ok) return null;
  return <div className="p-message">{r.message}</div>;
}

/** A comment thread: text, replies, reply, resolve / reopen. Resolve first sends the text being typed. */
export function Thread({ p, e, close }: { p: PlacedComment; e: WriteState | null; close?: () => void }) {
  const [reply, setReply] = useState("");
  const [r, setR] = useState<WriteResult | null>(null);
  const [sending, setSending] = useState(false);
  const op = async (body: Record<string, unknown>, after = () => {}) => {
    if (!e) return;
    setSending(true);
    const res = await write(e, p.section, { ref: p.ref, index: p.index, ...body });
    setSending(false);
    setR(res);
    if (res.ok) after();
  };
  // clicking an option answers at once ("A — …"): the decision also rewrites the block (text proposed by the agent, status decided).
  // The text box is for any other answer, in the owner's own words.
  const chosen = p.c.options?.find((o) => p.c.replies.some((x) => x.author === "owner" && x.text.startsWith(`${o.key} — `)))?.key;
  const choose = (key: string, text: string) => op({ action: "comment_reply", text: `${key} — ${text}`, option: key });
  const sendReply = () => reply.trim() && op({ action: "comment_reply", text: reply }, () => setReply(""));
  const [edit, setEdit] = useState<{ reply?: number; text: string } | null>(null);
  const saveEdit = () => edit?.text.trim() && op({ action: "comment_edit", reply: edit.reply, text: edit.text }, () => setEdit(null));
  /** Owner text: editable in place ("edit" link). */
  const editable = (text: string, n: number | undefined, cls: string) =>
    edit && edit.reply === n ? (
      <div className={cls}>
        <textarea
          className="thread-input"
          rows={Math.min(8, Math.max(2, Math.ceil(edit.text.length / 42)))}
          autoFocus
          value={edit.text}
          onChange={(ev) => setEdit({ reply: n, text: ev.target.value })}
          onKeyDown={(ev) => {
            ev.stopPropagation();
            if (ev.key === "Escape") setEdit(null);
            if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) saveEdit();
          }}
        />
        <div className="thread-actions">
          <button className="p-button" disabled={sending || !edit.text.trim()} onClick={saveEdit}>
            Save
          </button>
          <button className="p-link" onClick={() => setEdit(null)}>
            cancel
          </button>
        </div>
      </div>
    ) : (
      <div className={cls}>
        {text}
        {e?.allowed && (
          <button className="p-link thread-edit" title="Correct this text" onClick={() => setEdit({ reply: n, text })}>
            edit
          </button>
        )}
      </div>
    );
  /** Resolve: the text being typed is sent first as a reply (never lost); with no reply to a question that awaits one, ask to confirm. */
  const resolve = () => {
    const text = reply.trim();
    if (!text && awaitsReply(p.c) && !confirm("The agent is waiting for your reply. Resolve without replying?")) return;
    const done = () => (setReply(""), close?.());
    if (text) op({ action: "comment_reply", text, resolve: true }, done);
    else op({ action: "comment_resolve", resolved: true }, done);
  };
  return (
    <div className={`thread${p.c.resolved ? " resolved" : ""}`} onClick={(ev) => ev.stopPropagation()}>
      <div className="thread-head">
        <span className={`thread-author ${p.c.author}`}>{AUTHOR_NAMES[p.c.author]}</span>
        {p.c.date && <span className="thread-date">{p.c.date}</span>}
        <span className="thread-place">{placeOf(p)}</span>
        {close && (
          <button className="thread-close" onClick={close} title="Close (Esc)">
            ×
          </button>
        )}
      </div>
      {awaitsLabel(p.c) && <div className={`thread-awaits awaits-${p.c.awaits}${p.c.resolved ? " done" : ""}`}>{p.c.resolved ? `${awaitsLabel(p.c)} · resolved` : awaitsLabel(p.c)}</div>}
      {p.c.text && (p.c.author === "owner" ? editable(p.c.text, undefined, "thread-text") : <div className="thread-text">{p.c.text}</div>)}
      {p.c.observed && (
        <div className="thread-part">
          <span className="thread-label">What happens now</span>
          {p.c.observed}
        </div>
      )}
      {p.c.problem && (
        <div className="thread-part">
          <span className="thread-label">Why it's a problem</span>
          {p.c.problem}
        </div>
      )}
      {p.c.question && <div className="thread-question">{p.c.question}</div>}
      {p.c.options && p.c.options.length > 0 && (
        <div className="thread-options">
          {p.c.options.map((o) => (
            <button
              key={o.key}
              className={`thread-option${o.recommended ? " recommended" : ""}${o.key === chosen ? " chosen" : ""}`}
              disabled={!e?.allowed || p.c.resolved || sending || chosen !== undefined}
              title={chosen ? (o.key === chosen ? "Your answer" : "Already answered: write below to change your mind") : o.rule ? "Answers with this option: the block's rule is rewritten as shown and marked decided" : "Answers with this option: the block is marked decided"}
              onClick={() => choose(o.key, o.text)}
            >
              <b>{o.key}</b> {o.keep && <span className="thread-keep">Leave as is:</span>} {o.text}
              {o.recommended && <span className="thread-reco">recommended by the agent</span>}
              {o.rule && <span className="thread-rule">The rule will become: “{o.rule}”</span>}
            </button>
          ))}
        </div>
      )}
      {p.c.replies.map((x, i) => (
        <div key={i} className="thread-reply">
          <span className={`thread-author ${x.author}`}>{AUTHOR_NAMES[x.author]}</span>
          {x.date && <span className="thread-date">{x.date}</span>}
          {x.author === "owner" ? editable(x.text, i, "thread-reply-text") : <div>{x.text}</div>}
        </div>
      ))}
      {e?.allowed ? (
        <>
          <textarea
            className="thread-input"
            rows={2}
            value={reply}
            placeholder={p.c.resolved ? "Reply…" : p.c.awaits === "choice" ? (chosen ? "Add something, or change your mind…" : "Other answer, in your own words…") : p.c.awaits === "information" ? "The information asked for, in a few words…" : p.c.awaits === "opinion" ? "Your opinion, in a few words…" : "Reply…"}
            onChange={(ev) => setReply(ev.target.value)}
            onKeyDown={(ev) => {
              ev.stopPropagation();
              if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) sendReply();
            }}
          />
          <Message r={r} />
          <div className="thread-actions">
            <button className="p-button" disabled={sending || !reply.trim()} onClick={sendReply}>
              Reply
            </button>
            <button
              className={p.c.resolved ? "p-link" : "p-button resolve"}
              disabled={sending}
              title={p.c.resolved ? "Reopen this comment: it shows again" : "Resolve this comment: it no longer shows (it stays in the file, with the replies)"}
              onClick={() => (p.c.resolved ? op({ action: "comment_resolve", resolved: false }) : resolve())}
            >
              {p.c.resolved ? "Reopen" : reply.trim() ? "Reply and resolve" : "Resolve"}
            </button>
            {p.c.author === "owner" && !p.c.replies.length && (
              <button className="p-link" disabled={sending} onClick={() => op({ action: "comment_remove" }, () => close?.())}>
                remove
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="p-note">{e?.reason ?? "Read only."}</div>
      )}
    </div>
  );
}

/** Input window for a new comment. */
export function NewThread({ place, save, cancel }: { place: string; save: (text: string) => Promise<WriteResult>; cancel: () => void }) {
  const [text, setText] = useState("");
  const [r, setR] = useState<WriteResult | null>(null);
  const [sending, setSending] = useState(false);
  const ok = async () => {
    if (!text.trim()) return;
    setSending(true);
    const res = await save(text);
    setSending(false);
    setR(res);
  };
  return (
    <div className="thread" onClick={(ev) => ev.stopPropagation()}>
      <div className="thread-head">
        <span className="thread-author owner">New comment</span>
        <span className="thread-place">{place}</span>
        <button className="thread-close" onClick={cancel} title="Cancel (Esc)">
          ×
        </button>
      </div>
      <textarea
        className="thread-input"
        rows={3}
        autoFocus
        value={text}
        placeholder="Write a comment…"
        onChange={(ev) => setText(ev.target.value)}
        onKeyDown={(ev) => {
          ev.stopPropagation();
          if (ev.key === "Escape") cancel();
          if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) ok();
        }}
      />
      <Message r={r} />
      <div className="thread-actions">
        <button className="p-button" disabled={sending || !text.trim()} onClick={ok}>
          Save
        </button>
        <button className="p-link" onClick={cancel}>
          cancel
        </button>
      </div>
    </div>
  );
}

/** Where to put a pin, in sketch coordinates. */
export interface PositionedPin { p: PlacedComment; x: number; y: number }
export interface Draft { x: number; y: number; place: string; send: (text: string) => Promise<WriteResult> }

/** Layer above React Flow: pins follow panning and zoom, without growing. */
export function CommentLayer({ pins, open, e, draft, cancelDraft, hideResolved }: { pins: PositionedPin[]; open?: string; e: WriteState | null; draft?: Draft | null; cancelDraft: () => void; hideResolved?: boolean }) {
  const v = useViewport();
  const screen = (x: number, y: number) => ({ left: x * v.zoom + v.x, top: y * v.zoom + v.y });
  const chosen = pins.find((x) => x.p.key === open);
  useEffect(() => {
    const f = (ev: KeyboardEvent) => ev.key === "Escape" && (chosen ? withThread() : draft && cancelDraft());
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, [chosen, draft, cancelDraft]);
  return (
    <div className="comment-layer">
      {pins
        .filter((x) => !hideResolved || !x.p.c.resolved || x.p.key === open)
        .map((x) => (
          <div key={x.p.key} className="pin-place" style={screen(x.x, x.y)}>
            <Pin p={x.p} active={x.p.key === open} onClick={() => withThread(x.p.key === open ? undefined : x.p.key)} />
          </div>
        ))}
      {chosen && (
        <Bubble pos={screen(chosen.x, chosen.y)}>
          <Thread key={chosen.p.key} p={chosen.p} e={e} close={() => withThread()} />
        </Bubble>
      )}
      {draft && (
        <>
          <div className="pin-place" style={screen(draft.x, draft.y)}>
            <span className="pin owner draft">+</span>
          </div>
          <Bubble pos={screen(draft.x, draft.y)}>
            <NewThread place={draft.place} save={draft.send} cancel={cancelDraft} />
          </Bubble>
        </>
      )}
    </div>
  );
}

/** Window next to the pin, kept inside the visible area. */
function Bubble({ pos, children }: { pos: { left: number; top: number }; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  useEffect(() => {
    const el = ref.current, parent = el?.parentElement;
    if (!el || !parent) return;
    const W = parent.clientWidth, H = parent.clientHeight;
    const x = pos.left + 22 + el.offsetWidth > W - 8 ? -(el.offsetWidth + 30) : 0;
    const y = Math.min(0, H - 8 - (pos.top - 10 + el.offsetHeight));
    setOffset({ x, y: Math.max(y, -(pos.top - 18)) });
  }, [pos.left, pos.top]);
  return (
    <div ref={ref} className="bubble" style={{ left: pos.left + 22 + offset.x, top: pos.top - 10 + offset.y }}>
      {children}
    </div>
  );
}
