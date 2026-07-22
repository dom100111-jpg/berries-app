import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Rect, Text as SvgText, TSpan } from "react-native-svg";
import { BoardTemplateLayer } from "./BoardTemplateLayer";
import { CameraEngine } from "./CameraEngine";
import type { StrokePreview } from "./ClassroomRealtime";
import type { BoardBounds, BoardObject, BoardPoint, DrawingTool, ResizeHandle, TextObject } from "./ClassroomTypes";
import { createId } from "./ClassroomTypes";
import { GestureEngine } from "./GestureEngine";
import { SelectionEngine } from "./SelectionEngine";
import { StrokeEngine } from "./StrokeEngine";
import { createShapeObject, createStrokeObject, createTextObject, findTopObject, normalizeBounds, objectBounds, resizeObject, translateObject } from "./WhiteboardObjects";
import { renderTeachingTool } from "./TeachingToolRenderer";
import type { ClassroomSession } from "./ClassroomSession";
import type { WhiteboardState } from "./WhiteboardEngine";

type Props = {
  session: ClassroomSession;
  state: WhiteboardState;
  tool: DrawingTool;
  color: string;
  strokeWidth: number;
  canDraw: boolean;
  onSelection: (object: BoardObject | null) => void;
  isTeacher?: boolean;
  followTeacher?: boolean;
};

type TextDraft = { point: BoardPoint; screenPoint: BoardPoint; value: string; mode: "box" | "document"; original?: TextObject } | null;

function wrapText(value: string, maxChars: number): string[] {
  const output: string[] = [];
  for (const paragraph of value.split("\n")) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (!words.length) { output.push(""); continue; }
    let line = "";
    for (const word of words) {
      if (!line) line = word;
      else if (`${line} ${word}`.length <= maxChars) line += ` ${word}`;
      else { output.push(line); line = word; }
    }
    if (line) output.push(line);
  }
  return output;
}

function pointFromEvent(event: any): BoardPoint {
  return { x: Number(event.nativeEvent.locationX || 0), y: Number(event.nativeEvent.locationY || 0), pressure: Number(event.nativeEvent.force || 0.5), t: Date.now() };
}

export function renderBoardObject(object: BoardObject) {
  if (object.kind === "stroke") {
    return <Path key={object.id} d={StrokeEngine.toPath(object.points)} fill="none" stroke={object.color} strokeWidth={object.width} strokeLinecap="round" strokeLinejoin="round" opacity={object.opacity ?? (object.tool === "highlighter" ? 0.3 : 1)} />;
  }
  const b = object.bounds;
  const transform = object.rotation ? `rotate(${object.rotation} ${b.x + b.width / 2} ${b.y + b.height / 2})` : undefined;
  if (object.kind === "text") {
    const lineHeight = object.lineHeight || object.fontSize * 1.35;
    const lines = wrapText(object.text, Math.max(8, Math.floor(object.bounds.width / (object.fontSize * 0.58))));
    return <G key={object.id} transform={transform} opacity={object.opacity ?? 1}><SvgText x={object.bounds.x} y={object.bounds.y + object.fontSize} fill={object.color} fontSize={object.fontSize} fontWeight="500">{lines.map((line, index) => <TSpan key={index} x={object.bounds.x} dy={index === 0 ? 0 : lineHeight}>{line || " "}</TSpan>)}</SvgText></G>;
  }
  if (object.kind === "material") return <G key={object.id} transform={transform} opacity={object.opacity ?? 1}><Rect x={b.x} y={b.y} width={b.width} height={b.height} rx={14} fill="#ffffff" stroke="#60a5fa" strokeWidth={2} /><Rect x={b.x} y={b.y} width={b.width} height={38} rx={14} fill="#dbeafe" /><SvgText x={b.x + 13} y={b.y + 25} fill="#1d4ed8" fontSize={14} fontWeight="800">{object.materialKind.toUpperCase()}</SvgText><SvgText x={b.x + 14} y={b.y + 73} fill="#111827" fontSize={17} fontWeight="700">{object.title.slice(0, 24)}</SvgText><SvgText x={b.x + 14} y={b.y + 101} fill="#64748b" fontSize={12}>Tap to open · Page {object.page}</SvgText><Rect x={b.x + 14} y={b.y + b.height - 40} width={100} height={27} rx={8} fill="#0f67ff" /><SvgText x={b.x + 33} y={b.y + b.height - 21} fill="#fff" fontSize={11} fontWeight="800">OPEN FILE</SvgText></G>;
  if (object.kind === "teaching_tool") return <G key={object.id} transform={transform}>{renderTeachingTool(object)}</G>;
  if (object.shape === "line") return <G key={object.id} transform={transform}><Line x1={b.x} y1={b.y} x2={b.x + b.width} y2={b.y + b.height} stroke={object.color} strokeWidth={object.width} strokeLinecap="round" /></G>;
  if (object.shape === "rectangle") return <G key={object.id} transform={transform}><Rect x={b.x} y={b.y} width={b.width} height={b.height} fill={object.fillColor || "transparent"} stroke={object.color} strokeWidth={object.width} /></G>;
  if (object.shape === "ellipse") return <G key={object.id} transform={transform}><Ellipse cx={b.x + b.width / 2} cy={b.y + b.height / 2} rx={b.width / 2} ry={b.height / 2} fill={object.fillColor || "transparent"} stroke={object.color} strokeWidth={object.width} /></G>;
  if (object.shape === "triangle") return <G key={object.id} transform={transform}><Polygon points={`${b.x + b.width / 2},${b.y} ${b.x + b.width},${b.y + b.height} ${b.x},${b.y + b.height}`} fill={object.fillColor || "transparent"} stroke={object.color} strokeWidth={object.width} /></G>;
  if (object.shape === "square") { const size = Math.min(b.width, b.height); return <G key={object.id} transform={transform}><Rect x={b.x} y={b.y} width={size} height={size} fill={object.fillColor || "transparent"} stroke={object.color} strokeWidth={object.width} /></G>; }
  if (object.shape === "diamond") return <G key={object.id} transform={transform}><Polygon points={`${b.x + b.width/2},${b.y} ${b.x+b.width},${b.y+b.height/2} ${b.x+b.width/2},${b.y+b.height} ${b.x},${b.y+b.height/2}`} fill={object.fillColor || "transparent"} stroke={object.color} strokeWidth={object.width} /></G>;
  if (object.shape === "pentagon" || object.shape === "hexagon" || object.shape === "star") {
    const count = object.shape === "pentagon" ? 5 : object.shape === "hexagon" ? 6 : 10; const cx = b.x+b.width/2; const cy=b.y+b.height/2;
    const points = Array.from({length: count}, (_, index) => { const radius = object.shape === "star" && index % 2 ? 0.42 : 0.9; const angle = -Math.PI/2 + index*2*Math.PI/count; return `${cx+Math.cos(angle)*b.width/2*radius},${cy+Math.sin(angle)*b.height/2*radius}`; }).join(" ");
    return <G key={object.id} transform={transform}><Polygon points={points} fill={object.fillColor || "transparent"} stroke={object.color} strokeWidth={object.width} /></G>;
  }
  if (object.shape === "heart") return <G key={object.id} transform={transform}><Path d={`M ${b.x+b.width/2} ${b.y+b.height} C ${b.x-b.width*.1} ${b.y+b.height*.55}, ${b.x} ${b.y}, ${b.x+b.width*.25} ${b.y+b.height*.18} C ${b.x+b.width*.42} ${b.y-b.height*.02}, ${b.x+b.width*.5} ${b.y+b.height*.18}, ${b.x+b.width*.5} ${b.y+b.height*.28} C ${b.x+b.width*.5} ${b.y+b.height*.18}, ${b.x+b.width*.58} ${b.y-b.height*.02}, ${b.x+b.width*.75} ${b.y+b.height*.18} C ${b.x+b.width} ${b.y}, ${b.x+b.width*1.1} ${b.y+b.height*.55}, ${b.x+b.width/2} ${b.y+b.height} Z`} fill={object.fillColor || "transparent"} stroke={object.color} strokeWidth={object.width}/></G>;
  if (object.shape === "speech") return <G key={object.id} transform={transform}><Path d={`M ${b.x} ${b.y} H ${b.x+b.width} V ${b.y+b.height*.72} H ${b.x+b.width*.45} L ${b.x+b.width*.25} ${b.y+b.height} L ${b.x+b.width*.28} ${b.y+b.height*.72} H ${b.x} Z`} fill={object.fillColor || "transparent"} stroke={object.color} strokeWidth={object.width}/></G>;
  const endX = b.x + b.width; const endY = b.y + b.height; const angle = Math.atan2(b.height, b.width || 0.001); const size = Math.max(10, object.width * 4);
  const a1 = { x: endX - size * Math.cos(angle - Math.PI / 6), y: endY - size * Math.sin(angle - Math.PI / 6) }; const a2 = { x: endX - size * Math.cos(angle + Math.PI / 6), y: endY - size * Math.sin(angle + Math.PI / 6) };
  return <G key={object.id} transform={transform}><Line x1={b.x} y1={b.y} x2={endX} y2={endY} stroke={object.color} strokeWidth={object.width} strokeLinecap="round" /><Polygon points={`${endX},${endY} ${a1.x},${a1.y} ${a2.x},${a2.y}`} fill={object.color} /></G>;
}

function ResizeHandleView({ handle, screen, zoom, object, onPreview, onCommit }: { handle: ResizeHandle; screen: BoardPoint; zoom: number; object: BoardObject; onPreview: (object: BoardObject) => void; onCommit: (object: BoardObject) => void }) {
  const current = useRef(object);
  useEffect(() => { current.current = object; }, [object]);
  const origin = useRef(object);
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { origin.current = current.current; },
    onPanResponderMove: (_, gesture) => {
      const bounds = objectBounds(origin.current);
      const dx = gesture.dx / zoom;
      const dy = gesture.dy / zoom;
      const next = { ...bounds };
      if (handle.includes("w")) { next.x += dx; next.width -= dx; } else next.width += dx;
      if (handle.includes("n")) { next.y += dy; next.height -= dy; } else next.height += dy;
      current.current = resizeObject(origin.current, next);
      onPreview(current.current);
    },
    onPanResponderRelease: () => onCommit(current.current),
  }), [handle, onCommit, onPreview, zoom]);
  return <View {...responder.panHandlers} style={[styles.resizeHandle, { left: screen.x - 8, top: screen.y - 8 }]} />;
}

export function InfiniteWhiteboard({ session, state, tool, color, strokeWidth, canDraw, onSelection, isTeacher = false, followTeacher = false }: Props) {
  const [viewport, setViewport] = useState({ width: 1, height: 1 });
  const [camera, setCamera] = useState(state.camera);
  const [draftPoints, setDraftPoints] = useState<BoardPoint[]>([]);
  const draftPointsRef = useRef<BoardPoint[]>([]);
  const [previewObject, setPreviewObject] = useState<BoardObject | null>(null);
  const previewObjectRef = useRef<BoardObject | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [remotePreviews, setRemotePreviews] = useState<Record<string, StrokePreview>>({});
  const [laser, setLaser] = useState<BoardPoint | null>(null);
  const [textDraft, setTextDraft] = useState<TextDraft>(null);
  const cameraEngine = useRef(new CameraEngine(state.camera));
  const gestureEngine = useRef(new GestureEngine());
  const selectionEngine = useRef(new SelectionEngine());
  const startCamera = useRef(state.camera);
  const startPoint = useRef<BoardPoint | null>(null);
  const startWorld = useRef<BoardPoint | null>(null);
  const originalObject = useRef<BoardObject | null>(null);
  const activeStrokeId = useRef<string | null>(null);
  const erased = useRef(new Set<string>());
  const lastPreviewAt = useRef(0);
  const cameraMoved = useRef(false);
  const myUserId = session.getState().context?.identity.userId || "";
  const canManipulate = useCallback((object: BoardObject | null | undefined) => Boolean(object && canDraw && !object.locked && (isTeacher || object.authorId === myUserId)), [canDraw, isTeacher, myUserId]);

  useEffect(() => session.subscribe((event) => {
    if (event.type !== "preview") return;
    if (event.preview.finished) {
      setRemotePreviews((previous) => { const next = { ...previous }; delete next[event.preview.strokeId]; return next; });
    } else setRemotePreviews((previous) => ({ ...previous, [event.preview.strokeId]: event.preview }));
  }), [session]);

  const objects = useMemo(() => {
    if (!previewObject) return state.objects;
    const exists = state.objects.some((object) => object.id === previewObject.id);
    return exists ? state.objects.map((object) => object.id === previewObject.id ? previewObject : object) : [...state.objects, previewObject];
  }, [previewObject, state.objects]).map((object, index) => ({ object, index })).sort((a, b) => (a.object.zIndex ?? a.index) - (b.object.zIndex ?? b.index)).map((item) => item.object);
  const selected = objects.find((object) => object.id === selectedId) || null;

  const updateCamera = useCallback((next: ReturnType<CameraEngine["get"]>) => {
    cameraEngine.current.set(next);
    setCamera(next);
  }, []);
  useEffect(() => {
    if (!isTeacher && followTeacher) updateCamera(state.camera);
  }, [followTeacher, isTeacher, state.camera, updateCamera]);

  const eraseAt = useCallback((world: BoardPoint) => {
    if (!canDraw) return;
    const object = findTopObject(objects.filter((item) => !erased.current.has(item.id)), world);
    if (object && canManipulate(object)) {
      erased.current.add(object.id);
      session.dispatch("object.delete", { objectId: object.id, deletedObject: object }).catch(() => undefined);
    }
  }, [canDraw, canManipulate, objects, session]);

  const finishStroke = useCallback(async () => {
    const points = draftPointsRef.current;
    if (!activeStrokeId.current || points.length < 1) return;
    const context = session.getState().context;
    if (!context) return;
    const now = new Date().toISOString();
    const object = createStrokeObject({ id: activeStrokeId.current, authorId: context.identity.userId, authorName: context.identity.displayName, createdAt: now, updatedAt: now, tool: tool === "highlighter" ? "highlighter" : "pencil", color, width: tool === "highlighter" ? Math.max(12, strokeWidth * 4) : strokeWidth, opacity: tool === "highlighter" ? 0.3 : 1 }, points);
    draftPointsRef.current = [];
    setDraftPoints([]);
    setPreviewObject(null);
    await session.dispatch("object.add", { object });
    await session.sendPreview({ strokeId: object.id, userId: object.authorId, authorName: object.authorName, color: object.color, width: object.width, opacity: object.opacity || 1, points: [], finished: true });
    activeStrokeId.current = null;
  }, [color, session, strokeWidth, tool]);

  const commitText = useCallback(async () => {
    if (!textDraft?.value.trim()) { setTextDraft(null); return; }
    const context = session.getState().context;
    if (!context) return;
    const now = new Date().toISOString();
    const original = textDraft.original;
    const fontSize = original?.fontSize || Math.max(18, strokeWidth * 6);
    const base = createTextObject({ id: original?.id || createId("text"), authorId: original?.authorId || context.identity.userId, authorName: original?.authorName || context.identity.displayName, createdAt: original?.createdAt || now, updatedAt: now, color: original?.color || color, fontSize, locked: original?.locked }, textDraft.point, textDraft.value.trim(), fontSize);
    const visibleWidth = Math.max(160, (viewport.width - textDraft.screenPoint.x - 18) / Math.max(camera.zoom, 0.1));
    const maxChars = Math.max(12, Math.floor(visibleWidth / (fontSize * 0.58)));
    const lines = textDraft.mode === "document" ? wrapText(textDraft.value.trim(), maxChars) : textDraft.value.split("\n");
    const object: TextObject = { ...base, textMode: textDraft.mode, lineHeight: fontSize * 1.35, bounds: textDraft.mode === "document" ? { x: textDraft.point.x, y: textDraft.point.y, width: visibleWidth, height: Math.max(fontSize * 2, lines.length * fontSize * 1.35 + 16) } : base.bounds };
    setTextDraft(null);
    await session.dispatch(original ? "object.update" : "object.add", original ? { object, previousObject: original } : { object });
  }, [color, session, strokeWidth, textDraft]);

  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (event) => {
      cameraMoved.current = false;
      const touches = event.nativeEvent.touches || [];
      if (touches.length >= 2) {
        const mapped = touches.map((touch: any) => ({ pageX: touch.locationX ?? touch.pageX, pageY: touch.locationY ?? touch.pageY }));
        const pinch = gestureEngine.current.beginPinch(mapped, camera.zoom);
        startPoint.current = pinch?.center || null;
        startCamera.current = camera;
        return;
      }
      const screen = pointFromEvent(event);
      const world = cameraEngine.current.screenToWorld(screen);
      startPoint.current = screen;
      startWorld.current = world;
      startCamera.current = camera;
      erased.current.clear();
      gestureEngine.current.startLongPress(() => {
        const object = selectionEngine.current.selectAt(objects, world);
        setSelectedId(object?.id || null);
        onSelection(object);
      });
      if (tool === "pencil" || tool === "highlighter") {
        if (!canDraw) return;
        activeStrokeId.current = createId("stroke");
        draftPointsRef.current = [world];
        setDraftPoints([world]);
        session.sendCursor(world.x, world.y, color, tool, "drawing").catch(() => undefined);
      } else if (["line", "rectangle", "square", "ellipse", "triangle", "diamond", "pentagon", "hexagon", "star", "heart", "speech", "arrow"].includes(tool)) {
        if (!canDraw) return;
        const context = session.getState().context;
        if (!context) return;
        const now = new Date().toISOString();
        const object = createShapeObject({ id: createId("shape"), authorId: context.identity.userId, authorName: context.identity.displayName, createdAt: now, updatedAt: now, color, width: strokeWidth }, tool as any, world, world);
        previewObjectRef.current = object;
        setPreviewObject(object);
      } else if (tool === "eraser") eraseAt(world);
      else if (["text", "text-box", "text-document"].includes(tool) && canDraw) {
        const existing = findTopObject(objects, world);
        if (existing?.kind === "text" && canManipulate(existing)) setTextDraft({ point: { x: existing.bounds.x, y: existing.bounds.y }, screenPoint: screen, value: existing.text, mode: existing.textMode || "box", original: existing });
        else setTextDraft({ point: world, screenPoint: screen, value: "", mode: tool === "text-document" ? "document" : "box" });
      }
      else if (tool === "laser") setLaser(world);
      else if (tool === "select") {
        const object = selectionEngine.current.selectAt(objects, world);
        setSelectedId(object?.id || null);
        onSelection(object);
        originalObject.current = canManipulate(object) ? object : null;
      }
    },
    onPanResponderMove: (event, pan) => {
      gestureEngine.current.cancelLongPress();
      const touches = event.nativeEvent.touches || [];
      if (touches.length >= 2) {
        const mapped = touches.map((touch: any) => ({ pageX: touch.locationX ?? touch.pageX, pageY: touch.locationY ?? touch.pageY }));
        const next = gestureEngine.current.updatePinch(mapped);
        if (next) {
          cameraEngine.current.set(startCamera.current);
          const zoomed = cameraEngine.current.zoomAt(startPoint.current || next.center, next.zoom);
          cameraEngine.current.set(zoomed);
          updateCamera(cameraEngine.current.pan(next.dx, next.dy));
          cameraMoved.current = true;
        }
        return;
      }
      const screen = pointFromEvent(event);
      const world = cameraEngine.current.screenToWorld(screen);
      if (tool === "hand") {
        cameraEngine.current.set(startCamera.current);
        updateCamera(cameraEngine.current.pan(pan.dx, pan.dy));
        cameraMoved.current = true;
      } else if ((tool === "pencil" || tool === "highlighter") && canDraw) {
        const nextPoints = StrokeEngine.append(draftPointsRef.current, world, 0.5 / camera.zoom);
        draftPointsRef.current = nextPoints;
        setDraftPoints(nextPoints);
        if (activeStrokeId.current && Date.now() - lastPreviewAt.current > 45) {
          lastPreviewAt.current = Date.now();
          const context = session.getState().context;
          if (context) {
            session.sendPreview({ strokeId: activeStrokeId.current, userId: context.identity.userId, authorName: context.identity.displayName, color, width: tool === "highlighter" ? Math.max(12, strokeWidth * 4) : strokeWidth, opacity: tool === "highlighter" ? 0.3 : 1, points: nextPoints }).catch(() => undefined);
            session.sendCursor(world.x, world.y, color, tool, "drawing").catch(() => undefined);
          }
        }
      } else if (["line", "rectangle", "square", "ellipse", "triangle", "diamond", "pentagon", "hexagon", "star", "heart", "speech", "arrow"].includes(tool) && previewObjectRef.current && startWorld.current) {
        const object = { ...previewObjectRef.current, bounds: normalizeBounds(startWorld.current, world), updatedAt: new Date().toISOString() } as BoardObject;
        previewObjectRef.current = object;
        setPreviewObject(object);
      } else if (tool === "eraser") eraseAt(world);
      else if (tool === "laser") {
        setLaser(world);
        session.sendCursor(world.x, world.y, color, tool, "active").catch(() => undefined);
      } else if (tool === "select" && originalObject.current && startWorld.current && canManipulate(originalObject.current)) {
        const object = translateObject(originalObject.current, world.x - startWorld.current.x, world.y - startWorld.current.y);
        previewObjectRef.current = object;
        setPreviewObject(object);
      }
    },
    onPanResponderRelease: async (event, pan) => {
      gestureEngine.current.cancelLongPress();
      gestureEngine.current.endPinch();
      if (tool === "pencil" || tool === "highlighter") await finishStroke();
      else if (["line", "rectangle", "square", "ellipse", "triangle", "diamond", "pentagon", "hexagon", "star", "heart", "speech", "arrow"].includes(tool) && previewObjectRef.current && previewObjectRef.current.kind === "shape" && previewObjectRef.current.bounds.width + previewObjectRef.current.bounds.height > 4) {
        const object = previewObjectRef.current;
        previewObjectRef.current = null;
        setPreviewObject(null);
        await session.dispatch("object.add", { object });
      } else if (tool === "select" && previewObjectRef.current && originalObject.current && (Math.abs(pan.dx) + Math.abs(pan.dy) > 2)) {
        const object = previewObjectRef.current;
        const original = originalObject.current;
        previewObjectRef.current = null;
        setPreviewObject(null);
        originalObject.current = null;
        if (original.groupId) {
          const before = objectBounds(original); const after = objectBounds(object);
          const dx = after.x - before.x; const dy = after.y - before.y;
          let selectedUpdate = object;
          for (const item of state.objects.filter((value) => value.groupId === original.groupId && canManipulate(value))) {
            const updated = translateObject(item, dx, dy);
            await session.dispatch("object.update", { object: updated, previousObject: item });
            if (item.id === object.id) selectedUpdate = updated;
          }
          onSelection(selectedUpdate);
        } else {
          await session.dispatch("object.update", { object, previousObject: state.objects.find((item) => item.id === object.id) });
          onSelection(object);
        }
      } else if (tool === "select" && gestureEngine.current.registerTap() === "double") {
        const world = cameraEngine.current.screenToWorld(pointFromEvent(event));
        const object = findTopObject(objects, world);
        if (object) updateCamera(cameraEngine.current.zoomToBounds(objectBounds(object), viewport));
      }
      if (tool === "laser") setLaser(null);
      if (isTeacher && cameraMoved.current) await session.dispatch("board.camera", { camera: cameraEngine.current.get() });
      cameraMoved.current = false;
      session.sendCursor(0, 0, color, tool, "active").catch(() => undefined);
    },
    onPanResponderTerminate: () => {
      gestureEngine.current.cancelLongPress();
      gestureEngine.current.endPinch();
      draftPointsRef.current = [];
      previewObjectRef.current = null;
      setDraftPoints([]);
      setPreviewObject(null);
      setLaser(null);
    },
  }), [camera, canDraw, canManipulate, color, eraseAt, finishStroke, isTeacher, objects, onSelection, session, state.objects, strokeWidth, tool, updateCamera, viewport]);

  const selectedBounds = selected ? objectBounds(selected) : null;
  const minimap = useMemo(() => {
    const view = { x: -camera.x / camera.zoom, y: -camera.y / camera.zoom, width: viewport.width / camera.zoom, height: viewport.height / camera.zoom };
    const bounds = objects.map(objectBounds);
    const minX = Math.min(view.x, ...bounds.map((item) => item.x)) - 80;
    const minY = Math.min(view.y, ...bounds.map((item) => item.y)) - 80;
    const maxX = Math.max(view.x + view.width, ...bounds.map((item) => item.x + item.width)) + 80;
    const maxY = Math.max(view.y + view.height, ...bounds.map((item) => item.y + item.height)) + 80;
    const width = Math.max(1, maxX - minX); const height = Math.max(1, maxY - minY); const scale = Math.min(138 / width, 84 / height);
    return { minX, minY, scale, view };
  }, [camera, objects, viewport.height, viewport.width]);
  const navigateMiniMap = useCallback((event: any) => {
    const worldX = minimap.minX + Number(event.nativeEvent.locationX || 0) / minimap.scale;
    const worldY = minimap.minY + Number(event.nativeEvent.locationY || 0) / minimap.scale;
    updateCamera({ ...camera, x: viewport.width / 2 - worldX * camera.zoom, y: viewport.height / 2 - worldY * camera.zoom });
  }, [camera, minimap, updateCamera, viewport.height, viewport.width]);
  const corner = useCallback((bounds: BoardBounds, handle: ResizeHandle): BoardPoint => cameraEngine.current.worldToScreen({ x: handle.includes("w") ? bounds.x : bounds.x + bounds.width, y: handle.includes("n") ? bounds.y : bounds.y + bounds.height }), []);
  const commitResize = useCallback(async (object: BoardObject) => {
    previewObjectRef.current = null;
    setPreviewObject(null);
    await session.dispatch("object.update", { object, previousObject: state.objects.find((item) => item.id === object.id) });
    onSelection(object);
  }, [onSelection, session, state.objects]);

  return (
    <View style={styles.container} onLayout={(event) => setViewport({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}>
      <View style={StyleSheet.absoluteFill} {...responder.panHandlers}>
        <Svg width="100%" height="100%">
          <G transform={`translate(${camera.x} ${camera.y}) scale(${camera.zoom})`}>
            <BoardTemplateLayer templateKey={state.template} camera={camera} viewport={viewport} />
            {objects.map(renderBoardObject)}
            {draftPoints.length > 1 && <Path d={StrokeEngine.toPath(draftPoints)} fill="none" stroke={color} strokeWidth={tool === "highlighter" ? Math.max(12, strokeWidth * 4) : strokeWidth} opacity={tool === "highlighter" ? 0.3 : 1} strokeLinecap="round" strokeLinejoin="round" />}
            {Object.values(remotePreviews).map((preview) => <Path key={preview.strokeId} d={StrokeEngine.toPath(preview.points)} fill="none" stroke={preview.color} strokeWidth={preview.width} opacity={preview.opacity} strokeLinecap="round" strokeLinejoin="round" />)}
            {selectedBounds && <Rect x={selectedBounds.x} y={selectedBounds.y} width={selectedBounds.width} height={selectedBounds.height} fill="transparent" stroke="#0f67ff" strokeWidth={1.5 / camera.zoom} strokeDasharray={`${6 / camera.zoom},${4 / camera.zoom}`} />}
            {laser && <><Circle cx={laser.x} cy={laser.y} r={9 / camera.zoom} fill="#ef444466" /><Circle cx={laser.x} cy={laser.y} r={3 / camera.zoom} fill="#ef4444" /></>}
          </G>
        </Svg>
      </View>
      {selected && selectedBounds && canManipulate(selected) && (["nw", "ne", "sw", "se"] as ResizeHandle[]).map((handle) => <ResizeHandleView key={handle} handle={handle} screen={corner(selectedBounds, handle)} zoom={camera.zoom} object={selected} onPreview={setPreviewObject} onCommit={commitResize} />)}
      {selected && selectedBounds && canManipulate(selected) && <Pressable
        accessibilityLabel="Remove object from board"
        style={[styles.objectDelete, { left: corner(selectedBounds, "ne").x - 13, top: corner(selectedBounds, "ne").y - 32 }]}
        onPress={() => session.dispatch("object.delete", { objectId: selected.id, deletedObject: selected }).then(() => { setSelectedId(null); onSelection(null); }).catch(() => undefined)}
      ><MaterialCommunityIcons name="close" size={17} color="#fff" /></Pressable>}
      <Pressable style={styles.minimap} onPress={navigateMiniMap}>
        <Svg width="100%" height="100%">
          <Rect x={0} y={0} width="100%" height="100%" rx={9} fill="#ffffffee" stroke="#60a5fa" strokeWidth={1} />
          {objects.map((object) => { const bounds = objectBounds(object); return <Rect key={object.id} x={(bounds.x - minimap.minX) * minimap.scale} y={(bounds.y - minimap.minY) * minimap.scale} width={Math.max(2, bounds.width * minimap.scale)} height={Math.max(2, bounds.height * minimap.scale)} fill={object.kind === "material" ? "#f59e0b" : object.kind === "teaching_tool" ? "#8b5cf6" : "#334155"} opacity={0.7} />; })}
          <Rect x={(minimap.view.x - minimap.minX) * minimap.scale} y={(minimap.view.y - minimap.minY) * minimap.scale} width={minimap.view.width * minimap.scale} height={minimap.view.height * minimap.scale} fill="#0f67ff18" stroke="#0f67ff" strokeWidth={1.5} />
        </Svg>
        <Text style={styles.minimapLabel}>MAP</Text>
      </Pressable>
      <View style={styles.zoomBadge} pointerEvents="none"><Text style={styles.zoomText}>{Math.round(camera.zoom * 100)}%</Text></View>
      {textDraft?.mode === "document" && <KeyboardAvoidingView pointerEvents="box-none" style={StyleSheet.absoluteFill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={[styles.inlineTyping, { left: Math.max(8, textDraft.screenPoint.x), top: Math.max(8, textDraft.screenPoint.y), width: Math.max(150, viewport.width - textDraft.screenPoint.x - 12) }]}>
          <TextInput
            autoFocus
            multiline
            scrollEnabled={false}
            style={styles.inlineInput}
            placeholder="Type on the board…"
            placeholderTextColor="#94a3b8"
            value={textDraft.value}
            onChangeText={(value) => setTextDraft((current) => current ? { ...current, value } : null)}
          />
          <Pressable accessibilityLabel="Finish typing" style={styles.inlineDone} onPress={commitText}>
            <MaterialCommunityIcons name="check" size={18} color="#fff" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>}
      <Modal visible={Boolean(textDraft && textDraft.mode === "box")} transparent animationType="fade" onRequestClose={() => setTextDraft(null)}>
        <KeyboardAvoidingView style={[styles.modalShade, textDraft?.mode === "document" && styles.documentShade]} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={styles.textCard}>
            <Text style={styles.textTitle}>Add text box</Text>
            <TextInput autoFocus multiline scrollEnabled style={styles.textInput} placeholder="Type on the board…" value={textDraft?.value || ""} onChangeText={(value) => setTextDraft((current) => current ? { ...current, value } : null)} />
            <View style={styles.textActions}><Pressable style={styles.cancelButton} onPress={() => setTextDraft(null)}><Text style={styles.cancelText}>Cancel</Text></Pressable><Pressable style={styles.addButton} onPress={commitText}><Text style={styles.addText}>Add</Text></Pressable></View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, overflow: "hidden", backgroundColor: "#fff" },
  resizeHandle: { position: "absolute", width: 16, height: 16, borderRadius: 8, backgroundColor: "#fff", borderWidth: 3, borderColor: "#0f67ff" },
  objectDelete: { position: "absolute", zIndex: 90, width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: "#dc2626", borderWidth: 2, borderColor: "#fff", elevation: 5 },
  zoomBadge: { position: "absolute", right: 8, bottom: 8, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: "#111827cc" },
  minimap: { position: "absolute", left: 8, bottom: 8, width: 140, height: 86, borderRadius: 10, overflow: "hidden", elevation: 5 },
  minimapLabel: { position: "absolute", left: 6, top: 4, color: "#1d4ed8", fontSize: 7, fontWeight: "900" },
  zoomText: { color: "#fff", fontSize: 9, fontWeight: "900" },
  modalShade: { flex: 1, alignItems: "center", justifyContent: "center", padding: 22, backgroundColor: "#0f172a99" },
  textCard: { width: "100%", maxWidth: 440, borderRadius: 18, padding: 16, backgroundColor: "#fff" },
  documentShade: { justifyContent: "flex-start", paddingTop: 36, backgroundColor: "#eaf3ffee" },
  documentCard: { flex: 1, maxWidth: 620, borderRadius: 8 },
  documentHint: { marginBottom: 8, color: "#64748b", fontSize: 11, fontWeight: "700" },
  documentInput: { flex: 1, minHeight: 420, fontSize: 17, lineHeight: 24, backgroundColor: "#fff" },
  textTitle: { fontSize: 16, fontWeight: "900", color: "#111827", marginBottom: 10 },
  textInput: { minHeight: 110, borderWidth: 1, borderColor: "#bfdbfe", borderRadius: 12, padding: 12, color: "#111827", textAlignVertical: "top" },
  inlineTyping: { position: "absolute", minHeight: 42, flexDirection: "row", alignItems: "flex-start", zIndex: 100 },
  inlineInput: { flex: 1, minHeight: 42, padding: 0, paddingRight: 34, color: "#111827", fontSize: 18, lineHeight: 25, textAlignVertical: "top", backgroundColor: "transparent" },
  inlineDone: { position: "absolute", right: 0, top: 0, width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "#0f67ff" },
  textActions: { flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 12 },
  cancelButton: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: "#f1f5f9" },
  cancelText: { color: "#475569", fontWeight: "800" },
  addButton: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10, backgroundColor: "#0f67ff" },
  addText: { color: "#fff", fontWeight: "900" },
});
