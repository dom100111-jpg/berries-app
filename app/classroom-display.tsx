import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from "react-native";
import Svg, { Circle, G } from "react-native-svg";
import { BoardTemplateLayer } from "../src/BerriesClassroom/BoardTemplateLayer";
import { boardActionFromRow } from "../src/BerriesClassroom/BoardState";
import type { ConnectedDisplayPayload } from "../src/BerriesClassroom/ConnectedDisplayEngine";
import type { BoardAction, ClassroomCursor, WhiteboardSnapshot } from "../src/BerriesClassroom/ClassroomTypes";
import { DEFAULT_CAMERA } from "../src/BerriesClassroom/ClassroomTypes";
import { renderBoardObject } from "../src/BerriesClassroom/InfiniteWhiteboard";
import { WhiteboardEngine, type WhiteboardState } from "../src/BerriesClassroom/WhiteboardEngine";
import { supabase } from "../src/lib/supabase";

const EMPTY: WhiteboardState = { template: "blank", camera: DEFAULT_CAMERA, objects: [], revision: 0 };

export default function ClassroomDisplayRoute() {
  const params = useLocalSearchParams<{ code?: string | string[] }>();
  const initial = Array.isArray(params.code) ? params.code[0] : params.code;
  const [draft, setDraft] = useState(String(initial || "").replace(/\D/g, "").slice(0, 6));
  const [code, setCode] = useState(/^\d{6}$/.test(String(initial || "")) ? String(initial) : "");
  const [lessonTitle, setLessonTitle] = useState("Connected classroom");
  const [board, setBoard] = useState<WhiteboardState>(EMPTY);
  const [cursors, setCursors] = useState<ClassroomCursor[]>([]);
  const [viewport, setViewport] = useState({ width: 1, height: 1 });
  const [status, setStatus] = useState<"idle"|"connecting"|"live"|"error">(code ? "connecting" : "idle");
  const [message, setMessage] = useState("");
  const engine = useRef(new WhiteboardEngine());

  const load = useCallback(async () => {
    if (!code) return;
    const { data, error } = await supabase.rpc("get_teacher_classroom_display_state_phase3", { p_code: code });
    if (error) throw error;
    const value = data as Record<string, any> | null;
    if (!value?.active) throw new Error("This display code is invalid or has expired.");
    const snapshot = value.snapshot && typeof value.snapshot === "object" ? value.snapshot as WhiteboardSnapshot : null;
    const actions: BoardAction[] = (Array.isArray(value.actions) ? value.actions : []).map(boardActionFromRow);
    setLessonTitle(String(value.lessonTitle || "Connected classroom"));
    setBoard(engine.current.hydrate(snapshot, actions));
    setStatus("live"); setMessage("");
  }, [code]);

  useEffect(() => {
    if (!code) return;
    setStatus("connecting");
    load().catch((error) => { setStatus("error"); setMessage(error.message); });
    const channel = supabase.channel(`berries-classroom-display:${code}`)
      .on("broadcast", { event: "display-state" }, ({ payload }) => {
        const value = payload as ConnectedDisplayPayload;
        if (!value?.board) return;
        setLessonTitle(value.lessonTitle || "Connected classroom"); setBoard(value.board); setCursors(value.cursors || []); setStatus("live");
      })
      .subscribe();
    const timer = setInterval(() => load().catch(() => undefined), 3_000);
    return () => { clearInterval(timer); supabase.removeChannel(channel); };
  }, [code, load]);

  if (!code) return <SafeAreaView style={styles.pairPage}><View style={styles.pairCard}><MaterialCommunityIcons name="monitor-dashboard" size={58} color="#0f67ff"/><Text style={styles.pairTitle}>Berries classroom display</Text><Text style={styles.pairHelp}>Enter the six-digit code shown by the teacher.</Text><TextInput autoFocus value={draft} onChangeText={(value) => setDraft(value.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" maxLength={6} placeholder="000 000" style={styles.codeInput}/><Pressable disabled={draft.length !== 6} style={[styles.connect,draft.length!==6&&{opacity:.4}]} onPress={() => setCode(draft)}><Text style={styles.connectText}>Connect display</Text></Pressable></View></SafeAreaView>;

  return <SafeAreaView style={styles.page}>
    <View style={styles.header}><View><Text style={styles.title}>{lessonTitle}</Text><Text style={styles.live}>{status === "live" ? "● Live classroom display" : status === "error" ? message : "Connecting…"}</Text></View><View style={styles.readOnly}><MaterialCommunityIcons name="eye-outline" size={18} color="#1d4ed8"/><Text style={styles.readOnlyText}>View only</Text></View></View>
    <View style={styles.board} onLayout={(event)=>setViewport({width:event.nativeEvent.layout.width,height:event.nativeEvent.layout.height})}>
      {status === "connecting" && <ActivityIndicator style={styles.loader} size="large" color="#0f67ff"/>}
      <Svg width="100%" height="100%"><G transform={`translate(${board.camera.x} ${board.camera.y}) scale(${board.camera.zoom})`}><BoardTemplateLayer templateKey={board.template} camera={board.camera} viewport={viewport}/>{board.objects.map(renderBoardObject)}{cursors.map((cursor)=><G key={cursor.userId}><Circle cx={cursor.x} cy={cursor.y} r={7/board.camera.zoom} fill={cursor.color || "#ef4444"}/></G>)}</G></Svg>
    </View>
  </SafeAreaView>;
}

const styles=StyleSheet.create({
  pairPage:{flex:1,alignItems:"center",justifyContent:"center",padding:24,backgroundColor:"#eef6ff"},pairCard:{width:"100%",maxWidth:480,alignItems:"center",padding:30,borderRadius:24,backgroundColor:"#fff",borderWidth:1,borderColor:"#bfdbfe"},pairTitle:{marginTop:12,fontSize:24,fontWeight:"900",color:"#111827"},pairHelp:{marginTop:8,textAlign:"center",color:"#64748b"},codeInput:{width:"100%",marginTop:22,padding:16,borderRadius:14,borderWidth:2,borderColor:"#93c5fd",textAlign:"center",fontSize:30,letterSpacing:8,fontWeight:"900",color:"#0f172a"},connect:{width:"100%",marginTop:14,padding:16,borderRadius:14,alignItems:"center",backgroundColor:"#0f67ff"},connectText:{color:"#fff",fontWeight:"900"},page:{flex:1,backgroundColor:"#eef6ff"},header:{minHeight:68,paddingHorizontal:18,flexDirection:"row",alignItems:"center",justifyContent:"space-between",backgroundColor:"#fff",borderBottomWidth:1,borderBottomColor:"#dbeafe"},title:{fontSize:20,fontWeight:"900",color:"#111827"},live:{marginTop:3,color:"#16a34a",fontWeight:"800",fontSize:11},readOnly:{flexDirection:"row",alignItems:"center",gap:6,paddingHorizontal:12,paddingVertical:8,borderRadius:12,backgroundColor:"#dbeafe"},readOnlyText:{color:"#1d4ed8",fontWeight:"900"},board:{flex:1,margin:10,overflow:"hidden",borderRadius:18,borderWidth:2,borderColor:"#93c5fd",backgroundColor:"#fff"},loader:{position:"absolute",alignSelf:"center",top:"45%",zIndex:5}
});
