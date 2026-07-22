import type { ClassroomLayoutMode } from "./ClassroomTypes";

export const CLASSROOM_LAYOUTS: { key: ClassroomLayoutMode; label: string; description: string; icon: string }[] = [
  { key: "board", label: "Board", description: "Whiteboard fills the classroom with a compact video strip.", icon: "draw" },
  { key: "floating", label: "Floating video", description: "Use each participant's saved draggable and resizable bubble.", icon: "picture-in-picture-bottom-right-outline" },
  { key: "split", label: "Split", description: "Shared board beside a fixed participant rail.", icon: "view-split-vertical" },
  { key: "video", label: "Video focus", description: "Hide the board and give the live class maximum video space.", icon: "video-outline" },
  { key: "presentation", label: "Presentation", description: "Shared material is centered for the whole class.", icon: "presentation" },
  { key: "document", label: "Document", description: "Open the current class book or choose one from the shelf.", icon: "file-document-outline" },
  { key: "gallery", label: "Gallery", description: "Arrange everyone as a visible class gallery.", icon: "view-grid-outline" },
  { key: "focus", label: "Focus", description: "Hide nonessential controls and focus on teaching.", icon: "fullscreen" },
];

export class LayoutEngine {
  private mode: ClassroomLayoutMode = "board";
  get(): ClassroomLayoutMode { return this.mode; }
  set(mode: ClassroomLayoutMode): ClassroomLayoutMode { this.mode = mode; return mode; }
}
