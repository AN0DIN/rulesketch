import { TYPES } from "./types.ts";
import { NEXT_POINT } from "../src/layout/routing.ts";

/** SVG drawing of a shape (sketch block or legend icon). */
export function Shape({ type, w, h, thickness = 1.3, strokeColor, dash }: { type: string; w: number; h: number; thickness?: number; strokeColor?: string; dash?: string }) {
  const t = TYPES[type];
  const p = { fill: t.fill, stroke: strokeColor ?? t.stroke, strokeWidth: thickness, strokeDasharray: dash, vectorEffect: "non-scaling-stroke" as const };
  const e = thickness / 2; // keep the stroke inside the box
  const tip = type === "next" ? NEXT_POINT : Math.min(22, w * 0.15);
  let drawing;
  switch (type) {
    case "when":
      drawing = <rect x={e} y={e} width={w - 2 * e} height={h - 2 * e} rx={(h - 2 * e) / 2} {...p} />;
      break;
    case "question":
      drawing = <polygon points={`${w / 2},${e} ${w - e},${h / 2} ${w / 2},${h - e} ${e},${h / 2}`} {...p} />;
      break;
    case "stop":
      drawing = <polygon points={`${tip},${e} ${w - tip},${e} ${w - e},${h / 2} ${w - tip},${h - e} ${tip},${h - e} ${e},${h / 2}`} {...p} />;
      break;
    case "next":
      drawing = <polygon points={`${e},${e} ${w - tip},${e} ${w - e},${h / 2} ${w - tip},${h - e} ${e},${h - e} ${tip},${h / 2}`} {...p} />;
      break;
    case "definition": {
      const c = Math.min(14, w * 0.2);
      drawing = (
        <g>
          <path d={`M${e},${e} H${w - c} L${w - e},${c} V${h - e} H${e} Z`} {...p} />
          <path d={`M${w - c},${e} V${c} H${w - e}`} fill="none" stroke={p.stroke} strokeWidth={thickness} strokeDasharray={dash} vectorEffect="non-scaling-stroke" />
        </g>
      );
      break;
    }
    default:
      drawing = <rect x={e} y={e} width={w - 2 * e} height={h - 2 * e} {...p} />;
  }
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: "absolute", inset: 0, overflow: "visible" }} aria-hidden>
      {drawing}
    </svg>
  );
}
