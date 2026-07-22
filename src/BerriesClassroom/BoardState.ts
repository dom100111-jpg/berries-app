import type { BoardAction, LegacyBoardAction } from "./ClassroomTypes";

const LEGACY_ACTION_MAP: Record<string, BoardAction["actionType"]> = {
  pen: "object.add",
  text: "object.add",
  shape: "object.add",
  eraser: "object.delete",
  clear: "board.clear",
  undo: "history.undo",
  redo: "history.redo",
};

export function boardActionFromRow(row: Record<string, any>): BoardAction {
  const rawType = String(row.action_type || row.actionType || "");
  const rawPayload = (row.payload || {}) as Record<string, any>;
  const id = String(row.client_action_id || row.id);
  const userId = String(row.user_id || row.userId || "");
  const createdAt = String(row.created_at || row.createdAt || new Date().toISOString());
  let actionType = rawType as BoardAction["actionType"];
  let payload: Record<string, unknown> = rawPayload;
  if (rawType === "pen") {
    actionType = "object.add";
    payload = { object: {
      id: String(rawPayload.strokeId || id),
      kind: "stroke",
      authorId: String(rawPayload.authorId || userId),
      authorName: String(rawPayload.authorName || "Participant"),
      createdAt: String(rawPayload.createdAt || createdAt),
      updatedAt: String(rawPayload.createdAt || createdAt),
      tool: rawPayload.tool === "highlighter" ? "highlighter" : "pencil",
      color: String(rawPayload.color || "#111827"),
      width: Number(rawPayload.width || 3),
      opacity: rawPayload.tool === "highlighter" ? 0.3 : 1,
      points: Array.isArray(rawPayload.points) ? rawPayload.points : [],
    } };
  } else if (rawType === "shape" && rawPayload.kind === "board_template") {
    actionType = "board.template";
    const legacy: Record<string, string> = { plain: "blank", math: "math_squares", cartesian: "cartesian_plane", primary: "primary_writing" };
    payload = { template: legacy[String(rawPayload.template)] || rawPayload.template || "blank" };
  } else if (rawType === "clear") actionType = "board.clear";
  else if (rawType === "undo") actionType = "history.undo";
  else if (rawType === "redo") actionType = "history.redo";
  return {
    id,
    whiteboardId: String(row.whiteboard_id || row.whiteboardId || ""),
    userId,
    actionType,
    payload,
    createdAt,
  };
}

export function migrateLegacyAction(row: LegacyBoardAction, whiteboardId: string): BoardAction | null {
  const actionType = LEGACY_ACTION_MAP[row.action_type];
  if (!actionType) return null;
  return {
    id: row.id,
    whiteboardId,
    userId: row.user_id,
    actionType,
    payload: row.payload,
    createdAt: row.created_at,
  };
}
