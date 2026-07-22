import { router, useLocalSearchParams } from "expo-router";
import { ArrowLeft, Pencil } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Image, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import { mergePublicChatIdentities } from "./ChatPreferencesEngine";
import type { ChatProfile } from "./ChatTypes";
import { getChatInitials, normalizeChatAvatarUrl } from "./ChatUtils";

export default function ChatContactProfileScreen() {
  const params = useLocalSearchParams<{ userId?: string | string[] }>();
  const userId = Array.isArray(params.userId) ? params.userId[0] : params.userId || "";
  const [profile, setProfile] = useState<ChatProfile | null>(null);
  const [alias, setAlias] = useState("");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const auth = await supabase.auth.getUser();
      if (!auth.data.user || !userId) return;
      const [profileResult, aliasResult] = await Promise.all([
        supabase.from("profiles").select("id, full_name, username, avatar_url, bio, email, phone").eq("id", userId).maybeSingle(),
        supabase.from("berries_chat_contact_aliases").select("alias_name").eq("owner_user_id", auth.data.user.id).eq("contact_user_id", userId).maybeSingle(),
      ]);
      const visible = await mergePublicChatIdentities(profileResult.data ? [profileResult.data as ChatProfile] : []);
      if (!active) return;
      setProfile(visible[0] || null);
      const saved = String(aliasResult.data?.alias_name || "");
      setAlias(saved); setDraft(saved);
    })().finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [userId]);

  async function saveAlias() {
    const { error } = await supabase.rpc("berries_chat_set_contact_alias", { p_contact_user_id: userId, p_alias_name: draft, p_note: null });
    if (error) return Alert.alert("Contact name", error.message);
    setAlias(draft.trim()); setEditing(false);
  }

  if (loading) return <SafeAreaView style={styles.center}><ActivityIndicator /></SafeAreaView>;
  const realName = profile?.full_name || profile?.username || profile?.email || "Berries contact";
  const name = alias || realName;
  const avatar = normalizeChatAvatarUrl(profile?.avatar_url);
  return <SafeAreaView style={styles.screen}>
    <View style={styles.header}><Pressable onPress={() => router.back()}><ArrowLeft size={24} color="#0f172a" /></Pressable><Text style={styles.headerTitle}>Contact</Text><Pressable onPress={() => setEditing(true)}><Pencil size={21} color="#0f172a" /></Pressable></View>
    <View style={styles.body}>
      <Pressable onPress={() => avatar && setPhotoOpen(true)}>{avatar ? <Image source={{uri: avatar}} style={styles.avatar}/> : <View style={styles.fallback}><Text style={styles.initials}>{getChatInitials(name)}</Text></View>}</Pressable>
      <Text style={styles.name}>{name}</Text>
      {alias ? <Text style={styles.realName}>{realName}</Text> : null}
      {profile?.username ? <Text style={styles.meta}>@{profile.username}</Text> : null}
      {profile?.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
      <Text style={styles.hint}>The saved name is private to your account and does not change this person’s profile.</Text>
    </View>
    <Modal visible={editing} transparent animationType="fade"><View style={styles.backdrop}><View style={styles.card}><Text style={styles.cardTitle}>Save contact as</Text><TextInput value={draft} onChangeText={setDraft} placeholder={realName} style={styles.input}/><View style={styles.row}><Pressable onPress={() => setEditing(false)}><Text>Cancel</Text></Pressable><Pressable onPress={() => void saveAlias()}><Text style={styles.save}>Save</Text></Pressable></View></View></View></Modal>
    <Modal visible={photoOpen} transparent animationType="fade"><Pressable style={styles.photoBackdrop} onPress={() => setPhotoOpen(false)}>{avatar ? <Image source={{uri:avatar}} style={styles.fullPhoto} resizeMode="contain"/> : null}</Pressable></Modal>
  </SafeAreaView>;
}
const styles=StyleSheet.create({screen:{flex:1,backgroundColor:"#f8fafc"},center:{flex:1,alignItems:"center",justifyContent:"center"},header:{height:58,paddingHorizontal:16,flexDirection:"row",alignItems:"center",justifyContent:"space-between",backgroundColor:"#fff"},headerTitle:{fontSize:18,fontWeight:"900"},body:{alignItems:"center",padding:28},avatar:{width:144,height:144,borderRadius:72},fallback:{width:144,height:144,borderRadius:72,backgroundColor:"#111827",alignItems:"center",justifyContent:"center"},initials:{color:"#fff",fontSize:42,fontWeight:"900"},name:{fontSize:27,fontWeight:"900",marginTop:18},realName:{fontSize:14,color:"#64748b",marginTop:4},meta:{fontSize:14,color:"#64748b",marginTop:8},bio:{fontSize:15,color:"#334155",textAlign:"center",marginTop:18,lineHeight:22},hint:{fontSize:12,color:"#64748b",textAlign:"center",marginTop:28,maxWidth:320},backdrop:{flex:1,backgroundColor:"rgba(0,0,0,.4)",alignItems:"center",justifyContent:"center",padding:24},card:{width:"100%",backgroundColor:"#fff",borderRadius:20,padding:20},cardTitle:{fontSize:18,fontWeight:"900"},input:{borderWidth:1,borderColor:"#cbd5e1",borderRadius:12,padding:12,marginTop:14},row:{flexDirection:"row",justifyContent:"flex-end",gap:24,marginTop:18},save:{fontWeight:"900",color:"#1d4ed8"},photoBackdrop:{flex:1,backgroundColor:"#000",alignItems:"center",justifyContent:"center"},fullPhoto:{width:"100%",height:"80%"}});
