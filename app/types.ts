export const TYPES: Record<string, { label: string; fill: string; stroke: string; help: string }> = {
  when: { label: "WHEN", fill: "#e1d5e7", stroke: "#9673a6", help: "what starts it, and how often" },
  question: { label: "QUESTION", fill: "#fff2cc", stroke: "#d6b656", help: "the answer is on the arrow" },
  action: { label: "ACTION", fill: "#dae8fc", stroke: "#6c8ebf", help: "something it does" },
  stop: { label: "STOP", fill: "#f8cecc", stroke: "#b85450", help: "“text the user reads”" },
  next: { label: "NEXT", fill: "#f3f9f1", stroke: "#7fae63", help: "link to another section (click to go there)" },
  definition: { label: "DEFINITION", fill: "#ffffff", stroke: "#666666", help: "meaning of a word, joined by a dotted line" },
};
