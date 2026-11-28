import { useState } from "react";
import { Shape } from "./Shape.tsx";
import { TYPES } from "./types.ts";
import { readRoute } from "./route.ts";
import { STATUS_LABELS } from "../src/format/schema.ts";
import { LOOKS, PENDING_LABEL } from "./Nodes.tsx";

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
          <div className="legend-title">State of a rule (its outline)</div>
          {([["in_code", "Plain: already in the product"], ["provisional", STATUS_LABELS.provisional.long], ["decided", "Green with ✓: decided by you, not in the product yet"], ["pending", PENDING_LABEL]] as const).map(([s, label]) => (
            <div key={s} className="legend-row">
              <span className="legend-icon">
                <Shape type="action" w={34} h={20} strokeColor={LOOKS[s].stroke} dash={LOOKS[s].dash} thickness={LOOKS[s].thickness} />
              </span>
              <span>{label}</span>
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
