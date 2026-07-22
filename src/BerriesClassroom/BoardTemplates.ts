import type { BoardTemplateKey } from "./ClassroomTypes";

export type BoardTemplate = {
  key: BoardTemplateKey;
  label: string;
  icon: string;
  background: string;
  lineColor: string;
  majorLineColor: string;
  spacing: number;
};

export const BOARD_TEMPLATES: BoardTemplate[] = [
  { key: "blank", label: "Blank", icon: "checkbox-blank-outline", background: "#ffffff", lineColor: "transparent", majorLineColor: "transparent", spacing: 28 },
  { key: "ruled", label: "Ruled", icon: "format-line-spacing", background: "#fffef9", lineColor: "#cbd5e1", majorLineColor: "#94a3b8", spacing: 32 },
  { key: "grid", label: "Grid", icon: "grid", background: "#ffffff", lineColor: "#dbeafe", majorLineColor: "#bfdbfe", spacing: 28 },
  { key: "graph", label: "Graph", icon: "chart-scatter-plot", background: "#ffffff", lineColor: "#dbeafe", majorLineColor: "#93c5fd", spacing: 20 },
  { key: "dots", label: "Dots", icon: "dots-grid", background: "#ffffff", lineColor: "#cbd5e1", majorLineColor: "#94a3b8", spacing: 28 },
  { key: "music_staff", label: "Music Staff", icon: "music-clef-treble", background: "#fffef9", lineColor: "#94a3b8", majorLineColor: "#64748b", spacing: 13 },
  { key: "primary_writing", label: "Primary Writing", icon: "format-letter-case", background: "#fffdf8", lineColor: "#93c5fd", majorLineColor: "#fca5a5", spacing: 48 },
  { key: "kindergarten", label: "Kindergarten", icon: "teddy-bear", background: "#fffdf7", lineColor: "#bfdbfe", majorLineColor: "#f9a8d4", spacing: 64 },
  { key: "math_squares", label: "Math Squares", icon: "calculator-variant-outline", background: "#fffef9", lineColor: "#c7d2fe", majorLineColor: "#a5b4fc", spacing: 36 },
  { key: "cartesian_plane", label: "Cartesian Plane", icon: "axis-arrow", background: "#ffffff", lineColor: "#e2e8f0", majorLineColor: "#64748b", spacing: 30 },
];

export function getBoardTemplate(key: BoardTemplateKey): BoardTemplate {
  return BOARD_TEMPLATES.find((template) => template.key === key) || BOARD_TEMPLATES[0];
}

export function isBoardTemplateKey(value: unknown): value is BoardTemplateKey {
  return typeof value === "string" && BOARD_TEMPLATES.some((template) => template.key === value);
}
