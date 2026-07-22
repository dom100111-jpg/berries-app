import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import type { ConnectedDisplaySession } from "./ConnectedDisplayEngine";

type Props = {
  visible: boolean;
  value: ConnectedDisplaySession | null;
  loading: boolean;
  onStart: () => void;
  onStop: () => void;
  onClose: () => void;
};

export function ConnectedDisplayPanel({ visible, value, loading, onStart, onStop, onClose }: Props) {
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (!visible) setCopied(false); }, [visible]);
  const copy = async () => {
    if (!value) return;
    await Clipboard.setStringAsync(value.url);
    setCopied(true);
  };
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
    <View style={styles.shade}><View style={styles.card}>
      <View style={styles.header}><View style={{ flex: 1 }}><Text style={styles.title}>Connected classroom display</Text><Text style={styles.subtitle}>Show this live board on a TV, laptop or projector.</Text></View><Pressable style={styles.close} onPress={onClose}><MaterialCommunityIcons name="close" size={24} color="#475569" /></Pressable></View>
      {!value ? <View style={styles.empty}>
        <MaterialCommunityIcons name="monitor-dashboard" size={54} color="#0f67ff" />
        <Text style={styles.emptyTitle}>Connect a second screen</Text>
        <Text style={styles.help}>This does not capture your phone screen. It opens a clean, read-only copy of the shared classroom board.</Text>
        <Pressable disabled={loading} style={styles.primary} onPress={onStart}>{loading ? <ActivityIndicator color="#fff" /> : <><MaterialCommunityIcons name="link-plus" size={20} color="#fff" /><Text style={styles.primaryText}>Create display code</Text></>}</Pressable>
      </View> : <View style={styles.body}>
        <View style={styles.qr}><QRCode value={value.url} size={176} color="#0f172a" backgroundColor="#fff" /></View>
        <Text style={styles.step}>On the TV, laptop or projector, open the display page and enter:</Text>
        <Text selectable style={styles.code}>{value.code.slice(0, 3)} {value.code.slice(3)}</Text>
        <Text selectable numberOfLines={2} style={styles.url}>{value.url}</Text>
        <View style={styles.actions}><Pressable style={styles.secondary} onPress={() => copy().catch((error) => Alert.alert("Copy link", error.message))}><MaterialCommunityIcons name={copied ? "check" : "content-copy"} size={18} color="#0f67ff" /><Text style={styles.secondaryText}>{copied ? "Copied" : "Copy link"}</Text></Pressable><Pressable style={styles.stop} onPress={onStop}><MaterialCommunityIcons name="stop-circle-outline" size={18} color="#b91c1c" /><Text style={styles.stopText}>Stop display</Text></Pressable></View>
        <Text style={styles.note}>The display follows board templates, writing, objects and the classroom cursor. It cannot control the lesson.</Text>
      </View>}
    </View></View>
  </Modal>;
}

const styles = StyleSheet.create({
  shade:{flex:1,justifyContent:"flex-end",backgroundColor:"#0f172a88"},card:{maxHeight:"92%",borderTopLeftRadius:24,borderTopRightRadius:24,backgroundColor:"#fff",paddingBottom:24},header:{flexDirection:"row",padding:20,borderBottomWidth:1,borderBottomColor:"#dbeafe"},title:{fontSize:20,fontWeight:"900",color:"#111827"},subtitle:{marginTop:4,color:"#64748b",fontSize:12,fontWeight:"700"},close:{width:38,height:38,borderRadius:19,alignItems:"center",justifyContent:"center",backgroundColor:"#f1f5f9"},empty:{alignItems:"center",padding:28},emptyTitle:{marginTop:12,fontSize:18,fontWeight:"900",color:"#111827"},help:{maxWidth:460,marginTop:8,textAlign:"center",lineHeight:20,color:"#64748b"},primary:{marginTop:22,minWidth:230,height:52,borderRadius:14,flexDirection:"row",gap:8,alignItems:"center",justifyContent:"center",backgroundColor:"#0f67ff"},primaryText:{color:"#fff",fontWeight:"900"},body:{alignItems:"center",padding:22},qr:{padding:12,borderRadius:16,borderWidth:1,borderColor:"#dbeafe",backgroundColor:"#fff"},step:{marginTop:16,textAlign:"center",color:"#475569",fontWeight:"700"},code:{marginTop:8,fontSize:38,letterSpacing:6,fontWeight:"900",color:"#0f172a"},url:{marginTop:8,maxWidth:520,textAlign:"center",color:"#2563eb",fontSize:11},actions:{marginTop:18,flexDirection:"row",gap:10},secondary:{height:45,paddingHorizontal:18,borderRadius:12,flexDirection:"row",gap:7,alignItems:"center",backgroundColor:"#eff6ff"},secondaryText:{color:"#0f67ff",fontWeight:"900"},stop:{height:45,paddingHorizontal:18,borderRadius:12,flexDirection:"row",gap:7,alignItems:"center",backgroundColor:"#fef2f2"},stopText:{color:"#b91c1c",fontWeight:"900"},note:{marginTop:16,maxWidth:480,textAlign:"center",color:"#64748b",fontSize:11,lineHeight:16},
});
