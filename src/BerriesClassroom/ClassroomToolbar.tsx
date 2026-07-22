import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { BOARD_TEMPLATES } from "./BoardTemplates";
import type { BoardTemplateKey, DrawingTool, HistoryScope } from "./ClassroomTypes";
import { COLOR_PRESETS, DRAWING_TOOLS, PRIMARY_TOOLS, SHAPE_TOOLS } from "./WhiteboardTools";

type Props = {
  tool: DrawingTool;
  color: string;
  width: number;
  template: BoardTemplateKey;
  canDraw: boolean;
  isTeacher: boolean;
  historyScope: HistoryScope;
  onTool: (tool: DrawingTool) => void;
  onColor: (color: string) => void;
  onWidth: (width: number) => void;
  onTemplate: (template: BoardTemplateKey) => void;
  onUndo: () => void;
  onRedo: () => void;
  onHistoryScope: (scope: HistoryScope) => void;
};

export function ClassroomToolbar(props: Props) {
  const [showShapes, setShowShapes] = useState(false);
  const [showTextModes, setShowTextModes] = useState(false);
  const [showColors, setShowColors] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const chooseTool = (tool: DrawingTool) => {
    if (!props.canDraw && !["select", "hand", "laser"].includes(tool)) return;
    props.onTool(tool);
  };
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.row}>
        {PRIMARY_TOOLS.map((tool) => {
          const config = DRAWING_TOOLS[tool];
          const disabled = !props.canDraw && !["select", "hand", "laser"].includes(tool);
          const active = props.tool === tool || (tool === "text" && ["text-box", "text-document"].includes(props.tool));
          return <Pressable key={tool} disabled={disabled} onPress={() => tool === "text" ? setShowTextModes(true) : chooseTool(tool)} style={[styles.tool, active && styles.active, disabled && styles.disabled]}><MaterialCommunityIcons name={config.icon as any} size={19} color={active ? "#fff" : "#1e293b"} /><Text style={[styles.toolText, active && styles.activeText]}>{config.label}</Text></Pressable>;
        })}
        <Pressable onPress={() => setShowShapes(true)} style={[styles.tool, SHAPE_TOOLS.includes(props.tool) && styles.active]}><MaterialCommunityIcons name="shape-outline" size={19} color={SHAPE_TOOLS.includes(props.tool) ? "#fff" : "#1e293b"} /><Text style={[styles.toolText, SHAPE_TOOLS.includes(props.tool) && styles.activeText]}>Shapes</Text></Pressable>
        <Pressable onPress={() => setShowColors(true)} style={styles.tool}><View style={[styles.color, { backgroundColor: props.color }]} /><Text style={styles.toolText}>Color</Text></Pressable>
        <Pressable onPress={() => props.onWidth(props.width >= 8 ? 2 : props.width + 2)} style={styles.tool}><MaterialCommunityIcons name="format-line-weight" size={19} color="#1e293b" /><Text style={styles.toolText}>{props.width}px</Text></Pressable>
        <Pressable onPress={props.onUndo} style={styles.tool}><MaterialCommunityIcons name="undo" size={19} color="#1e293b" /><Text style={styles.toolText}>Undo</Text></Pressable>
        <Pressable onPress={props.onRedo} style={styles.tool}><MaterialCommunityIcons name="redo" size={19} color="#1e293b" /><Text style={styles.toolText}>Redo</Text></Pressable>
        {props.isTeacher && <Pressable onPress={() => props.onHistoryScope(props.historyScope === "mine" ? "classroom" : "mine")} style={styles.tool}><MaterialCommunityIcons name={props.historyScope === "classroom" ? "account-group" : "account"} size={19} color="#1e293b" /><Text style={styles.toolText}>{props.historyScope === "classroom" ? "Class" : "Mine"}</Text></Pressable>}
        <Pressable onPress={() => setShowTemplates(true)} style={styles.tool}><MaterialCommunityIcons name="view-grid-plus-outline" size={19} color="#1e293b" /><Text style={styles.toolText}>Board</Text></Pressable>
      </ScrollView>

      <PickerModal visible={showShapes} title="Shapes" onClose={() => setShowShapes(false)}>
        <View style={styles.grid}>{SHAPE_TOOLS.map((tool) => <Pressable key={tool} style={[styles.choice, props.tool === tool && styles.choiceActive]} onPress={() => { chooseTool(tool); setShowShapes(false); }}><MaterialCommunityIcons name={DRAWING_TOOLS[tool].icon as any} size={26} color={props.tool === tool ? "#fff" : "#0f67ff"} /><Text style={[styles.choiceText, props.tool === tool && styles.activeText]}>{DRAWING_TOOLS[tool].label}</Text></Pressable>)}</View>
      </PickerModal>
      <PickerModal visible={showTextModes} title="How do you want to type?" onClose={() => setShowTextModes(false)}>
        <View style={styles.grid}>
          {(["text-document", "text-box"] as DrawingTool[]).map((mode) => <Pressable key={mode} style={[styles.choice, props.tool === mode && styles.choiceActive]} onPress={() => { chooseTool(mode); setShowTextModes(false); }}><MaterialCommunityIcons name={DRAWING_TOOLS[mode].icon as any} size={26} color={props.tool === mode ? "#fff" : "#0f67ff"} /><Text style={[styles.choiceText, props.tool === mode && styles.activeText]}>{DRAWING_TOOLS[mode].label}</Text><Text style={[styles.choiceHint, props.tool === mode && styles.activeText]}>{mode === "text-document" ? "Keyboard on the live board; wraps at the visible edge" : "Movable Canva-style box"}</Text></Pressable>)}
        </View>
      </PickerModal>
      <PickerModal visible={showColors} title="Ink color" onClose={() => setShowColors(false)}>
        <View style={styles.colorGrid}>{COLOR_PRESETS.map((color) => <Pressable key={color} onPress={() => { props.onColor(color); setShowColors(false); }} style={[styles.largeColor, { backgroundColor: color }, props.color === color && styles.selectedColor]} />)}</View>
      </PickerModal>
      <PickerModal visible={showTemplates} title="Board template" onClose={() => setShowTemplates(false)}>
        <ScrollView contentContainerStyle={styles.grid}>{BOARD_TEMPLATES.map((template) => <Pressable key={template.key} disabled={!props.isTeacher} style={[styles.choice, props.template === template.key && styles.choiceActive, !props.isTeacher && props.template !== template.key && styles.disabled]} onPress={() => { props.onTemplate(template.key); setShowTemplates(false); }}><MaterialCommunityIcons name={template.icon as any} size={25} color={props.template === template.key ? "#fff" : "#0f67ff"} /><Text style={[styles.choiceText, props.template === template.key && styles.activeText]}>{template.label}</Text></Pressable>)}</ScrollView>
        {!props.isTeacher && <Text style={styles.teacherOnly}>Only the teacher changes the shared background.</Text>}
      </PickerModal>
    </>
  );
}

function PickerModal({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}><Pressable style={styles.shade} onPress={onClose}><Pressable style={styles.sheet} onPress={(event) => event.stopPropagation()}><View style={styles.sheetHeader}><Text style={styles.sheetTitle}>{title}</Text><Pressable onPress={onClose}><MaterialCommunityIcons name="close" size={22} color="#64748b" /></Pressable></View>{children}</Pressable></Pressable></Modal>;
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#dbeafe" },
  row: { paddingHorizontal: 8, paddingVertical: 6, gap: 6 },
  tool: { minWidth: 48, height: 46, borderRadius: 11, paddingHorizontal: 7, alignItems: "center", justifyContent: "center", gap: 1, backgroundColor: "#f1f5f9" },
  active: { backgroundColor: "#0f67ff" }, disabled: { opacity: 0.35 },
  toolText: { fontSize: 8, color: "#334155", fontWeight: "800" }, activeText: { color: "#fff" },
  color: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: "#cbd5e1" },
  shade: { flex: 1, justifyContent: "flex-end", backgroundColor: "#0f172a88" },
  sheet: { maxHeight: "70%", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, paddingBottom: 32, backgroundColor: "#fff" },
  sheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  sheetTitle: { fontSize: 17, fontWeight: "900", color: "#111827" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  choice: { width: "30%", minWidth: 94, height: 84, borderRadius: 14, borderWidth: 1, borderColor: "#dbeafe", alignItems: "center", justifyContent: "center", gap: 6 },
  choiceActive: { backgroundColor: "#0f67ff", borderColor: "#0f67ff" },
  choiceText: { fontSize: 10, fontWeight: "900", color: "#334155", textAlign: "center" },
  choiceHint: { paddingHorizontal: 4, color: "#64748b", fontSize: 7, fontWeight: "700", textAlign: "center" },
  colorGrid: { flexDirection: "row", flexWrap: "wrap", gap: 14, paddingVertical: 8 },
  largeColor: { width: 45, height: 45, borderRadius: 23, borderWidth: 2, borderColor: "#e2e8f0" },
  selectedColor: { borderColor: "#111827", borderWidth: 4, transform: [{ scale: 1.08 }] },
  teacherOnly: { marginTop: 14, color: "#64748b", fontSize: 11, fontWeight: "700" },
});
