import { useState } from "react";
import { Shape } from "./Shape.tsx";
import { TYPES } from "./types.ts";
import { readRoute } from "./route.ts";
import { STATUS_LABELS } from "../src/format/schema.ts";

export function Legend() {
  const [open, setOpen] = useState(() => readRoute().params.has("legend"));
  return (
    <>
      {open && (
        <div className="legend" role="dialog" aria-label="Legend">
          {Object.entries(TYPES).map(([type, t]) => (
            <div key={type} className="legend-row">
              <span className="legend-icon">
                <Shape type={type} w={34} h={20} />
              </span>
              <b>{t.label}</b>
              <span>{t.help}</span>
            </div>
          ))}
          <div className="legend-title">State of a rule (top left of the block)</div>
          {(Object.keys(STATUS_LABELS) as (keyof typeof STATUS_LABELS)[]).map((s) => (
            <div key={s} className="legend-row">
              <span className={`block-status status-${s} legend-status`}>{STATUS_LABELS[s].short}</span>
              <span>{STATUS_LABELS[s].long}</span>
            </div>
          ))}
        </div>
      )}
      <button className="legend-button" onClick={() => setOpen(!open)} aria-expanded={open}>
        Legend
      </button>
    </>
  );
}
