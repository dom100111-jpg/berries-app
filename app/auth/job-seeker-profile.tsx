import { supabase } from "../../src/lib/supabase";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function JobSeekerProfileScreen() {
  const router = useRouter();

  const [loading, setLoading] = useState(false);
  const [skills, setSkills] = useState("");
  const [experience, setExperience] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");

  const saveProfile = async () => {
    try {
      setLoading(true);

      const { data } = await supabase.auth.getUser();
      const user = data.user;

      if (!user) return;

      await supabase.from("job_seeker_profiles").insert({
        user_id: user.id,
        skills,
        experience,
        location_country: country,
        location_city: city,
      });

      setLoading(false);

      Alert.alert("Success", "Profile created", [
        { text: "Continue", onPress: () => router.replace("/jobs") },
      ]);
    } catch (e: any) {
      setLoading(false);
      Alert.alert("Error", e.message);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Job Seeker Profile</Text>

        <TextInput placeholder="Skills" value={skills} onChangeText={setSkills} style={styles.input} />
        <TextInput placeholder="Experience" value={experience} onChangeText={setExperience} style={styles.input} />
        <TextInput placeholder="Country" value={country} onChangeText={setCountry} style={styles.input} />
        <TextInput placeholder="City" value={city} onChangeText={setCity} style={styles.input} />

        <Pressable onPress={saveProfile} style={styles.button}>
          {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Save Profile</Text>}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f3f4f6" },
  content: { padding: 20 },
  title: { fontSize: 28, fontWeight: "900", marginBottom: 20 },
  input: {
    backgroundColor: "#fff",
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginBottom: 12,
  },
  button: {
    backgroundColor: "#081534",
    padding: 16,
    borderRadius: 16,
    alignItems: "center",
  },
  buttonText: { color: "#fff", fontWeight: "900" },
});