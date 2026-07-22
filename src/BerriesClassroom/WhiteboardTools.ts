import type { DrawingTool } from "./ClassroomTypes";

export type ToolConfig = {
  key: DrawingTool;
  label: string;
  icon: string;
  defaultWidth: number;
  defaultOpacity: number;
  createsObject: boolean;
};

export const DRAWING_TOOLS: Record<DrawingTool, ToolConfig> = {
  select: { key: "select", label: "Select", icon: "cursor-default-outline", defaultWidth: 1, defaultOpacity: 1, createsObject: false },
  hand: { key: "hand", label: "Move board", icon: "hand-back-right-outline", defaultWidth: 1, defaultOpacity: 1, createsObject: false },
  pencil: { key: "pencil", label: "Pencil", icon: "pencil", defaultWidth: 3, defaultOpacity: 1, createsObject: true },
  highlighter: { key: "highlighter", label: "Highlighter", icon: "format-color-highlight", defaultWidth: 16, defaultOpacity: 0.3, createsObject: true },
  eraser: { key: "eraser", label: "Eraser", icon: "eraser", defaultWidth: 24, defaultOpacity: 1, createsObject: false },
  line: { key: "line", label: "Line", icon: "minus", defaultWidth: 3, defaultOpacity: 1, createsObject: true },
  rectangle: { key: "rectangle", label: "Rectangle", icon: "rectangle-outline", defaultWidth: 3, defaultOpacity: 1, createsObject: true },
  ellipse: { key: "ellipse", label: "Circle", icon: "ellipse-outline", defaultWidth: 3, defaultOpacity: 1, createsObject: true },
  triangle: { key: "triangle", label: "Triangle", icon: "triangle-outline", defaultWidth: 3, defaultOpacity: 1, createsObject: true },
  arrow: { key: "arrow", label: "Arrow", icon: "arrow-top-right", defaultWidth: 3, defaultOpacity: 1, createsObject: true },
  text: { key: "text", label: "Text", icon: "format-text", defaultWidth: 1, defaultOpacity: 1, createsObject: true },
  "text-box": { key: "text-box", label: "Text box", icon: "form-textbox", defaultWidth: 1, defaultOpacity: 1, createsObject: true },
  "text-document": { key: "text-document", label: "Write page", icon: "file-document-edit-outline", defaultWidth: 1, defaultOpacity: 1, createsObject: true },
  square: { key: "square", label: "Square", icon: "square-outline", defaultWidth: 3, defaultOpacity: 1, createsObject: true },
  diamond: { key: "diamond", label: "Diamond", icon: "rhombus-outline", defaultWidth: 3, defaultOpacity: 1, createsObject: true },
  pentagon: { key: "pentagon", label: "Pentagon", icon: "pentagon-outline", defaultWidth: 3, defaultOpacity: 1, createsObject: true },
  hexagon: { key: "hexagon", label: "Hexagon", icon: "hexagon-outline", defaultWidth: 3, defaultOpacity: 1, createsObject: true },
  star: { key: "star", label: "Star", icon: "star-outline", defaultWidth: 3, defaultOpacity: 1, createsObject: true },
  heart: { key: "heart", label: "Heart", icon: "heart-outline", defaultWidth: 3, defaultOpacity: 1, createsObject: true },
  speech: { key: "speech", label: "Speech", icon: "message-outline", defaultWidth: 3, defaultOpacity: 1, createsObject: true },
  laser: { key: "laser", label: "Laser", icon: "laser-pointer", defaultWidth: 6, defaultOpacity: 0.9, createsObject: false },
};

export const PRIMARY_TOOLS: DrawingTool[] = ["select", "hand", "pencil", "highlighter", "eraser", "text", "laser"];
export const SHAPE_TOOLS: DrawingTool[] = ["line", "rectangle", "square", "ellipse", "triangle", "diamond", "pentagon", "hexagon", "star", "heart", "speech", "arrow"];
export const COLOR_PRESETS = ["#111827", "#ef4444", "#0f67ff", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#ffffff"];

export function isShapeTool(tool: DrawingTool): boolean {
  return SHAPE_TOOLS.includes(tool);
}
