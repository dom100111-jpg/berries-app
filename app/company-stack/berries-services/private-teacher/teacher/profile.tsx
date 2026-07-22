// app/company-stack/berries-services/private-teacher/teacher/profile.tsx
// TEACHER PROFILE – edit subjects, rates, settings, verification

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Platform,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { teacherService, type TeacherProfile, type TeacherSubject } from "../../../../../src/services/TeacherService";

const BLUE = "#0f67ff"; const TEXT = "#111827"; const MUTED = "#64748b";
const BORDER = "#dbeafe"; const GREEN = "#10b981"; const RED = "#ef4444";

export default function TeacherProfileScreen() {
  const [profile, setProfile] = useState<TeacherProfile | null>(null);
  const [subjects, setSubjects] = useState<TeacherSubject[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [hourlyRate, setHourlyRate] = useState("");
  const [acceptsOnline, setAcceptsOnline] = useState(true);
  const [acceptsInPerson, setAcceptsInPerson] = useState(false);

  const [newSubject, setNewSubject] = useState("");
  const [newLevel, setNewLevel] = useState("");
  const [newPrice, setNewPrice] = useState("");
  const [addingSubject, setAddingSubject] = useState(false);

  const load = useCallback(async () => {
    try { setLoading(true);
      const [prof, subs] = await Promise.all([teacherService.getMyProfile(), teacherService.getMySubjects()]);
      if (prof) { setProfile(prof); setFullName(prof.full_name||""); setDisplayName(prof.display_name||""); setBio(prof.bio||""); setHourlyRate(prof.hourly_rate?.toString()||""); setAcceptsOnline(prof.accepts_online??true); setAcceptsInPerson(prof.accepts_in_person??false); }
      setSubjects(subs);
    } catch {} finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const saveProfile = useCallback(async () => {
    if (!profile) return;
    try { setSaving(true);
      const updated = await teacherService.upsertProfile({...profile, full_name:fullName.trim(), display_name:displayName.trim()||null, bio:bio.trim()||null, hourly_rate:parseFloat(hourlyRate)||0, accepts_online:acceptsOnline, accepts_in_person:acceptsInPerson});
      setProfile(updated); Alert.alert("Saved","Profile updated.");
    } catch(e:any){Alert.alert("Error",e?.message||"Could not save.");}
    finally{setSaving(false);}
  }, [profile,fullName,displayName,bio,hourlyRate,acceptsOnline,acceptsInPerson]);

  const addSubject = useCallback(async () => {
    if(!newSubject.trim()){Alert.alert("Required","Subject required.");return;}
    try{setAddingSubject(true);
      const sub = await teacherService.addSubject(newSubject.trim(),newLevel.trim()||undefined,newPrice.trim()?parseFloat(newPrice):undefined);
      setSubjects(prev=>[...prev,sub]); setNewSubject(""); setNewLevel(""); setNewPrice("");
    }catch(e:any){Alert.alert("Error",e?.message||"Could not add.");}
    finally{setAddingSubject(false);}
  }, [newSubject,newLevel,newPrice]);

  const removeSubject = useCallback(async (id:string)=>{
    Alert.alert("Remove?","",[{text:"Cancel",style:"cancel"},{text:"Remove",style:"destructive",onPress:async()=>{try{await teacherService.removeSubject(id);setSubjects(prev=>prev.filter(s=>s.id!==id));}catch(e:any){Alert.alert("Error",e?.message||"Could not remove.");}}}]);
  },[]);

  if(loading){return<SafeAreaView style={st.safe}><View style={st.center}><ActivityIndicator size="large" color={BLUE}/></View></SafeAreaView>;}

  return (
    <SafeAreaView style={st.safe}>
      <View style={st.header}>
        <Pressable style={st.backBtn} onPress={()=>router.back()}><MaterialCommunityIcons name="chevron-left" size={24} color={TEXT}/></Pressable>
        <Text style={st.headerTitle}>Teacher Profile</Text>
        <View style={st.backBtn}/>
      </View>
      <KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":undefined} style={{flex:1}}>
        <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
          <Text style={st.section}>Basic Info</Text>
          <TextInput style={st.input} placeholder="Full Name" placeholderTextColor="#94a3b8" value={fullName} onChangeText={setFullName}/>
          <TextInput style={st.input} placeholder="Display Name" placeholderTextColor="#94a3b8" value={displayName} onChangeText={setDisplayName}/>
          <TextInput style={[st.input,st.bioInput]} placeholder="Bio" placeholderTextColor="#94a3b8" value={bio} onChangeText={setBio} multiline textAlignVertical="top"/>
          <Text style={st.section}>Rate & Settings</Text>
          <TextInput style={st.input} placeholder="Hourly Rate" placeholderTextColor="#94a3b8" value={hourlyRate} onChangeText={setHourlyRate} keyboardType="decimal-pad"/>
          <View style={st.toggleRow}>
            <Pressable style={[st.toggle,acceptsOnline&&st.toggleActive]} onPress={()=>setAcceptsOnline(!acceptsOnline)}><MaterialCommunityIcons name="laptop" size={16} color={acceptsOnline?"#fff":BLUE}/><Text style={[st.toggleText,acceptsOnline&&st.toggleTextActive]}>Online</Text></Pressable>
            <Pressable style={[st.toggle,acceptsInPerson&&st.toggleActive]} onPress={()=>setAcceptsInPerson(!acceptsInPerson)}><MaterialCommunityIcons name="map-marker" size={16} color={acceptsInPerson?"#fff":BLUE}/><Text style={[st.toggleText,acceptsInPerson&&st.toggleTextActive]}>In Person</Text></Pressable>
          </View>
          <Pressable style={[st.saveBtn,saving&&{opacity:.55}]} onPress={saveProfile} disabled={saving}>{saving?<ActivityIndicator color="#fff" size="small"/>:<Text style={st.saveText}>Save Profile</Text>}</Pressable>

          <Text style={st.section}>My Subjects</Text>
          {subjects.length===0&&<Text style={st.emptyText}>No subjects added yet.</Text>}
          {subjects.map(sub=>(<View key={sub.id} style={st.subjectRow}><View style={{flex:1}}><Text style={st.subjectLabel}>{sub.subject}{sub.level?` • ${sub.level}`:""}</Text>{sub.price_per_hour&&<Text style={st.subjectPrice}>$ {sub.price_per_hour}/hr</Text>}</View><Pressable onPress={()=>removeSubject(sub.id)} hitSlop={10}><MaterialCommunityIcons name="close-circle" size={20} color={RED}/></Pressable></View>))}

          <Text style={st.section}>Add Subject</Text>
          <View style={st.addRow}>
            <TextInput style={[st.input,st.addInput]} placeholder="Subject" placeholderTextColor="#94a3b8" value={newSubject} onChangeText={setNewSubject}/>
            <TextInput style={[st.input,st.addInput]} placeholder="Level" placeholderTextColor="#94a3b8" value={newLevel} onChangeText={setNewLevel}/>
            <TextInput style={[st.input,st.addInput]} placeholder="Price/hr" placeholderTextColor="#94a3b8" value={newPrice} onChangeText={setNewPrice} keyboardType="decimal-pad"/>
            <Pressable style={[st.addBtn,addingSubject&&{opacity:.55}]} onPress={addSubject} disabled={addingSubject}>{addingSubject?<ActivityIndicator color="#fff" size="small"/>:<MaterialCommunityIcons name="plus" size={20} color="#fff"/>}</Pressable>
          </View>

          <Text style={st.section}>Verification</Text>
          <View style={[st.verifyBadge,{backgroundColor:profile?.verification_status==="approved"?GREEN+"20":profile?.verification_status==="pending"?"#f59e0b20":"#ef444420"}]}>
            <MaterialCommunityIcons name={profile?.verification_status==="approved"?"check-circle":profile?.verification_status==="pending"?"clock-outline":"close-circle"} size={18} color={profile?.verification_status==="approved"?GREEN:profile?.verification_status==="pending"?"#f59e0b":RED}/>
            <Text style={[st.verifyText,{color:profile?.verification_status==="approved"?GREEN:profile?.verification_status==="pending"?"#f59e0b":RED}]}>{profile?.verification_status?.replace(/_/g," ").toUpperCase()||"PENDING"}</Text>
          </View>
          <View style={{height:80}}/>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const st=StyleSheet.create({
  safe:{flex:1,backgroundColor:"#f7fbff"},
  center:{flex:1,alignItems:"center",justifyContent:"center"},
  header:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:10,paddingTop:Platform.OS==="ios"?0:8,paddingBottom:10,borderBottomWidth:1,borderBottomColor:BORDER},
  backBtn:{width:40,height:40,borderRadius:20,alignItems:"center",justifyContent:"center"},
  headerTitle:{fontSize:17,fontWeight:"900",color:TEXT},
  body:{paddingHorizontal:16,paddingTop:14,paddingBottom:30},
  section:{fontSize:12,fontWeight:"900",color:TEXT,marginTop:20,marginBottom:8},
  input:{borderWidth:1,borderColor:BORDER,borderRadius:14,backgroundColor:"#fff",paddingHorizontal:14,paddingVertical:12,fontSize:14,fontWeight:"700",color:TEXT,marginBottom:8},
  bioInput:{minHeight:80,textAlignVertical:"top"},
  toggleRow:{flexDirection:"row",gap:8,marginBottom:8},
  toggle:{flex:1,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:6,paddingVertical:12,borderRadius:14,borderWidth:1,borderColor:BORDER,backgroundColor:"#fff"},
  toggleActive:{backgroundColor:BLUE,borderColor:BLUE},
  toggleText:{fontSize:13,fontWeight:"800",color:BLUE},
  toggleTextActive:{color:"#fff"},
  saveBtn:{marginTop:8,minHeight:52,borderRadius:999,backgroundColor:BLUE,alignItems:"center",justifyContent:"center"},
  saveText:{color:"#fff",fontSize:16,fontWeight:"900"},
  emptyText:{fontSize:12,fontWeight:"700",color:MUTED,textAlign:"center",paddingVertical:16},
  subjectRow:{flexDirection:"row",alignItems:"center",gap:8,paddingVertical:10,paddingHorizontal:14,backgroundColor:"#fff",borderRadius:14,borderWidth:1,borderColor:BORDER,marginBottom:6},
  subjectLabel:{fontSize:13,fontWeight:"800",color:TEXT},
  subjectPrice:{fontSize:11,fontWeight:"700",color:MUTED,marginTop:2},
  addRow:{flexDirection:"row",gap:6,alignItems:"center",marginBottom:6},
  addInput:{flex:1,marginBottom:0},
  addBtn:{width:42,height:42,borderRadius:21,backgroundColor:BLUE,alignItems:"center",justifyContent:"center"},
  verifyBadge:{flexDirection:"row",alignItems:"center",gap:8,paddingHorizontal:14,paddingVertical:12,borderRadius:14},
  verifyText:{fontSize:12,fontWeight:"900"},
});