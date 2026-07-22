export const CLASSROOM_ENGINE_VERSION = "4.0.0";

export type ClassroomRole = "teacher" | "student" | "assistant" | "observer";
export type PresenceActivity = "joining" | "active" | "drawing" | "typing" | "idle" | "disconnected";
export type ParticipantReaction = "raise-hand" | "thumbs-up" | "clap" | "heart" | "laugh" | null;

export type BoardTemplateKey =
  | "blank"
  | "ruled"
  | "grid"
  | "graph"
  | "dots"
  | "music_staff"
  | "primary_writing"
  | "kindergarten"
  | "math_squares"
  | "cartesian_plane";

export type DrawingTool =
  | "select"
  | "hand"
  | "pencil"
  | "highlighter"
  | "eraser"
  | "line"
  | "rectangle"
  | "ellipse"
  | "triangle"
  | "arrow"
  | "text"
  | "text-box"
  | "text-document"
  | "square"
  | "diamond"
  | "pentagon"
  | "hexagon"
  | "star"
  | "heart"
  | "speech"
  | "laser";

export type ShapeKind = "line" | "rectangle" | "ellipse" | "triangle" | "arrow" | "square" | "diamond" | "pentagon" | "hexagon" | "star" | "heart" | "speech";
export type BoardPoint = { x: number; y: number; pressure?: number; t?: number };
export type BoardBounds = { x: number; y: number; width: number; height: number };
export type BoardCamera = { x: number; y: number; zoom: number };

export type ClassroomLayoutMode = "board" | "floating" | "split" | "video" | "presentation" | "document" | "gallery" | "focus";
export type MaterialScope = "private" | "classroom";
export type MaterialKind = "pdf" | "image" | "audio" | "video" | "presentation" | "document" | "spreadsheet" | "book" | "other";
export type TeachingToolKind =
  | "ruler" | "protractor" | "compass" | "calculator" | "number_line" | "timer" | "dice" | "spinner"
  | "clock" | "fraction_bar" | "alphabet_cards" | "number_cards" | "shape_cards" | "flash_cards" | "sight_words"
  | "periodic_table" | "molecule" | "circuit" | "force_vector" | "solar_system" | "microscope" | "lab_equipment"
  | "world_map" | "compass_rose" | "weather" | "traffic_sign" | "money" | "timeline"
  | "anatomy" | "skeleton" | "music_staff" | "musical_notes" | "coordinate_plane" | "graph" | "coding_blocks"
  | "chess" | "dominoes";

export type BoardObjectBase = {
  id: string;
  authorId: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
  locked?: boolean;
  opacity?: number;
  rotation?: number;
  groupId?: string | null;
  zIndex?: number;
};

export type StrokeObject = BoardObjectBase & {
  kind: "stroke";
  tool: "pencil" | "highlighter";
  color: string;
  width: number;
  points: BoardPoint[];
};

export type ShapeObject = BoardObjectBase & {
  kind: "shape";
  shape: ShapeKind;
  color: string;
  fillColor?: string;
  width: number;
  bounds: BoardBounds;
};

export type TextObject = BoardObjectBase & {
  kind: "text";
  text: string;
  color: string;
  fontSize: number;
  bounds: BoardBounds;
  textMode?: "box" | "document";
  lineHeight?: number;
};

export type MaterialBoardObject = BoardObjectBase & {
  kind: "material";
  materialId: string;
  title: string;
  materialKind: MaterialKind;
  mimeType: string;
  page: number;
  bounds: BoardBounds;
};

export type TeachingToolObject = BoardObjectBase & {
  kind: "teaching_tool";
  teachingTool: TeachingToolKind;
  title: string;
  color: string;
  bounds: BoardBounds;
};

export type BoardObject = StrokeObject | ShapeObject | TextObject | MaterialBoardObject | TeachingToolObject;

export type BoardActionType =
  | "object.add"
  | "object.update"
  | "object.delete"
  | "board.clear"
  | "board.template"
  | "board.camera"
  | "history.undo"
  | "history.redo";

export type BoardAction = {
  id: string;
  whiteboardId: string;
  userId: string;
  actionType: BoardActionType;
  payload: Record<string, unknown>;
  createdAt: string;
};

export type LegacyBoardAction = {
  id: string;
  user_id: string;
  action_type: string;
  payload: Record<string, any>;
  created_at: string;
};

export type WhiteboardSnapshot = {
  version: 1;
  engineVersion: string;
  template: BoardTemplateKey;
  camera: BoardCamera;
  objects: BoardObject[];
  actionCursor: string | null;
  savedAt: string;
};

export type ParticipantLayout = {
  x: number;
  y: number;
  width: number;
  height: number;
  minimized: boolean;
  pinned: boolean;
};

export type ClassroomParticipant = {
  id: string;
  classroomId: string;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  role: ClassroomRole;
  cameraOn: boolean;
  micOn: boolean;
  canDraw: boolean;
  canSpeak: boolean;
  canChat: boolean;
  canShareMaterials: boolean;
  canPresent: boolean;
  canScreenShare: boolean;
  teacherMuted: boolean;
  videoDisabled: boolean;
  activity: PresenceActivity;
  reaction: ParticipantReaction;
  handRaisedAt: string | null;
  lastSeenAt: string | null;
  joinedAt: string;
  leftAt: string | null;
  layout: ParticipantLayout;
};

export type ClassroomMessage = {
  id: string;
  classroomId: string;
  senderId: string;
  senderName: string;
  message: string;
  attachmentMaterialId: string | null;
  attachmentName: string | null;
  attachmentMimeType: string | null;
  replyToId: string | null;
  pinnedAt: string | null;
  pinnedBy: string | null;
  reactions: Record<string, string[]>;
  createdAt: string;
};

export type ClassroomMaterialFolder = {
  id: string;
  ownerUserId: string;
  name: string;
  parentId: string | null;
  createdAt: string;
};

export type ClassroomMaterial = {
  id: string;
  ownerUserId: string;
  classroomId: string | null;
  folderId: string | null;
  title: string;
  description: string | null;
  kind: MaterialKind;
  mimeType: string;
  storageBucket: string | null;
  storagePath: string | null;
  sizeBytes: number;
  pageCount: number | null;
  durationSeconds: number | null;
  source: "upload" | "built_in";
  scope: MaterialScope;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type MaterialProgress = {
  materialId: string;
  userId: string;
  page: number;
  zoom: number;
  bookmarks: number[];
  annotations: Record<string, unknown>[];
  updatedAt: string;
};

export type ClassroomPresentation = {
  classroomId: string;
  materialId: string | null;
  presenterId: string | null;
  page: number;
  zoom: number;
  layoutMode: ClassroomLayoutMode;
  active: boolean;
  revision: number;
  updatedAt: string;
};

export type ClassroomPhase2State = {
  folders: ClassroomMaterialFolder[];
  materials: ClassroomMaterial[];
  presentation: ClassroomPresentation | null;
};

export type ClassroomCursor = {
  userId: string;
  displayName: string;
  x: number;
  y: number;
  color: string;
  tool: DrawingTool;
  activity: PresenceActivity;
  updatedAt: number;
};

export type ClassroomIdentity = {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  role: ClassroomRole;
};

export type ClassroomContext = {
  classroomId: string;
  lessonId: string;
  lessonTitle: string;
  status: "waiting" | "live" | "paused" | "ended";
  whiteboardId: string;
  boardLocked: boolean;
  videoEnabled: boolean;
  identity: ClassroomIdentity;
};

export type ClassroomMediaCredentials = {
  url: string;
  token: string;
  roomName: string;
  expiresAt?: string;
};

export type HistoryScope = "mine" | "classroom";
export type ResizeHandle = "nw" | "ne" | "sw" | "se";

export type ClassroomEngineEvent =
  | { type: "state" }
  | { type: "participant"; participant: ClassroomParticipant }
  | { type: "cursor"; cursor: ClassroomCursor }
  | { type: "preview"; preview: import("./ClassroomRealtime").StrokePreview }
  | { type: "message"; message: ClassroomMessage }
  | { type: "materials"; materials: ClassroomMaterial[] }
  | { type: "presentation"; presentation: ClassroomPresentation | null }
  | { type: "resources"; resources: import("./ClassroomResourceEngine").ClassroomResourceState }
  | { type: "connection"; connected: boolean }
  | { type: "sync"; status: "saving" | "synced" | "queued"; pending: number; message?: string }
  | { type: "error"; error: Error };

export const DEFAULT_CAMERA: BoardCamera = { x: 0, y: 0, zoom: 1 };

export function createId(prefix = "classroom"): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
