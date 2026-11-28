export type Side = "top" | "right" | "bottom" | "left" | "br";
export interface Box { x: number; y: number; w: number; h: number }
export interface NodeToPlace { id: string; w: number; h: number; defines?: string }
export interface LayoutEdge { id: string; from: string; to: string }
export interface LayoutResult {
  boxes: Record<string, Box>;
  sides: Record<string, { source: Side; target: Side }>; // per edge
  defSides: Record<string, { def: Side; block: Side }>; // side of the note and side of the linked block
  backEdges?: string[]; // edges that go back up the flow (loops)
}
