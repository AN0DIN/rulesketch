import { Fragment } from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { STATUS_LABELS, PACES, type Block, type Status } from "../src/format/schema.ts";
import { nextDetail, nextReference, displayText } from "../src/format/text.ts";
import { tableColumns, SHAPE_SIZES, shownRows, MARGIN, browserMeasurer } from "../src/layout/measure.ts";
import { definitionOrigin } from "../src/layout/geometry.ts";
import { Shape } from "./Shape.tsx";

const SIDES = [
  ["top", Position.Top],
  ["right", Position.Right],
  ["bottom", Position.Bottom],
  ["left", Position.Left],
] as const;

function Handles() {
  return (
    <>
      {SIDES.map(([name, pos]) => (
        <Handle key={`s-${name}`} id={`s-${name}`} type="source" position={pos} className="handle" isConnectable={false} />
      ))}
      {SIDES.map(([name, pos]) => (
        <Handle key={`t-${name}`} id={`t-${name}`} type="target" position={pos} className="handle" isConnectable={false} />
      ))}
      {/* bottom-right corner (middle of a diamond's bottom-right side): where back arrows arrive */}
      <Handle id="t-br" type="target" position={Position.Bottom} className="handle" style={{ left: "75%", top: "75%", bottom: "auto" }} isConnectable={false} />
    </>
  );
}

export type BlockData = { status?: Status; pending?: boolean; block: Block; w: number; h: number; zone: number; selected: boolean; linked: boolean; reference?: (id: string) => string | undefined };
export type BlockNode = Node<BlockData, "block">;

/** Outline of each state. "in_code" is the baseline: no change. */
export const LOOKS: Record<Status | "pending", { stroke?: string; dash?: string; thickness?: number }> = {
  in_code: {},
  provisional: { stroke: "#d08a3c", dash: "6 4", thickness: 1.8 },
  decided: { stroke: "#4f9a48", thickness: 2.2 },
  pending: { stroke: "#4f9a48", dash: "2 3", thickness: 2 },
};
export const PENDING_LABEL = "You answered: the agent has not rewritten this rule yet";

export function BlockNodeView({ data }: NodeProps<BlockNode>) {
  const { block, w, h, zone, selected, linked, reference, status, pending } = data;

  const f = SHAPE_SIZES[block.type];
  const mark = null; // comments are pins placed on top (app/Comments.tsx)
  const cls = `block block-${block.type}${selected ? " sel" : ""}${linked ? " linked" : ""}`;
  // State of the rule, by styling: what is already in the product stays plain; what is not true yet stands out.
  const look = pending ? LOOKS.pending : status ? LOOKS[status] : {};
  const hint = pending ? PENDING_LABEL : status ? STATUS_LABELS[status].long : undefined;
  return (
    <div className={cls} style={{ width: w, height: h }} title={block.type === "next" && block.target ? `Go to ${block.target}` : hint}>
      <Shape type={block.type} w={w} h={h} thickness={selected ? 3 : linked ? 2.2 : look.thickness ?? (block.type === "next" ? 1.1 : 1.3)} strokeColor={selected ? "#1f1f1f" : look.stroke} dash={look.dash} />
      {pending ? <span className="block-badge soon">written soon</span> : status === "decided" && <span className="block-badge check" aria-label={hint}>✓</span>}
      {block.type === "next" ? (
        <div className="text next" style={{ left: f.l, width: zone, top: 0, height: h }}>
          <div>
            <span className="ref-small">{block.id}</span>
            {mark}
            <div className="reference">{nextReference(block, reference ?? (() => undefined))}</div>
            {nextDetail(block) && <div className="detail">{nextDetail(block)}</div>}
          </div>
        </div>
      ) : block.type === "definition" ? (
        <div className="text def" style={{ left: f.l, top: f.v, width: zone }}>
          <b>
            {block.id}
            {mark} · {block.term}
          </b>
          : {block.text}
          {definitionOrigin(block, reference ?? (() => undefined)) && <div className="origin">{definitionOrigin(block, reference ?? (() => undefined))}</div>}
          <ValuesTable values={block.values} zone={zone} />
        </div>
      ) : (
        <div className="text" style={{ left: (w - zone) / 2, width: zone, top: 0, height: h }}>
          <div>
            <b className="ref">{block.id}</b>
            {block.type === "when" && block.pace && <span className="pace"> · {PACES[block.pace].short}</span>}
            {mark}
            <br />
            {displayText(block)}
          </div>
        </div>
      )}
      <Handles />
    </div>
  );
}

export type SectionData = { id: string; title: string; written: boolean; detail: string; summary?: string; hasError?: boolean; open: number };
export type SectionNode = Node<SectionData, "section">;

export function SectionNodeView({ data }: NodeProps<SectionNode>) {
  return (
    <div className={`map-card${data.written ? "" : " planned"}${data.hasError ? " has-error" : ""}`} title={data.summary ? data.detail : undefined}>
      <div className="map-title">
        {data.id} · {data.title}
      </div>
      {data.open > 0 && (
        <span className="comment-count on-map" title={`${data.open} agent question${data.open > 1 ? "s" : ""} waiting for your reply in this section`}>
          {data.open}
        </span>
      )}
      {/* the summary first; block counts (author information) show on hover */}
      {data.summary && !data.hasError ? <div className="map-summary">{data.summary}</div> : <div className="map-detail">{data.detail}</div>}
      <Handles />
    </div>
  );
}

export const nodeTypes = { block: BlockNodeView, section: SectionNodeView };

/**
 * Table of a definition's values. In a note (`zone` given): px columns computed as for the measure,
 * Every row is shown.
 */
export function ValuesTable({ values, zone }: { values: Block["values"]; zone?: number }) {
  if (!values.length) return null;
  const withEffect = values.some((v) => v.effect);
  const { shown, hidden } = zone ? shownRows(values) : { shown: values, hidden: 0 };
  const columns = zone
    ? tableColumns(browserMeasurer, shown, zone - MARGIN).cols.map((c) => `${Math.floor(c)}px`).join(" ")
    : withEffect ? "fit-content(32%) fit-content(28%) minmax(min-content, 1fr)" : "fit-content(55%) minmax(min-content, 1fr)";
  return (
    <>
      <div className={`values${zone ? "" : " full"}`} style={{ gridTemplateColumns: columns }}>
        {shown.map((v, i) => (
          <Fragment key={i}>
            <span className="v-name">{v.name}</span>
            <span className="v-value">{v.value}</span>
            {withEffect && <span className="v-effect">{v.effect}</span>}
          </Fragment>
        ))}
      </div>
    </>
  );
}
