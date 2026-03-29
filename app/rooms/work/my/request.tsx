import React, { useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { supabase } from "../../../../src/lib/supabase";

type RequestType =
  | "leave"
  | "overtime"
  | "late_clock_in"
  | "early_clock_out";

type RequestScreenProps = {
  onClose?: () => void;
};

export default function RequestScreen({ onClose }: RequestScreenProps) {
  const [requestType, setRequestType] = useState<RequestType>("leave");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);

  const requestOptions: RequestType[] = [
    "leave",
    "overtime",
    "late_clock_in",
    "early_clock_out",
  ];

  const handleSubmit = async () => {
    try {
      if (!reason.trim()) {
        Alert.alert("Error", "Please enter a reason");
        return;
      }

      setLoading(true);

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        Alert.alert("Error", "User not found");
        return;
      }

      const { error } = await supabase.from("work_requests").insert([
        {
          user_id: user.id,
          request_type: requestType,
          reason: reason.trim(),
          status: "pending",
        },
      ]);

      if (error) throw error;

      Alert.alert("Success", "Request submitted");
      setReason("");
      setRequestType("leave");
      onClose?.();
    } catch (error) {
      console.log(error);
      Alert.alert("Error", "Failed to submit request");
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.wrapper}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <Text style={styles.title}>Create Request</Text>
          <Text style={styles.subtitle}>
            Submit leave, overtime, late clock-in, or early clock-out requests.
          </Text>

          <Text style={styles.label}>Request Type</Text>
          <View style={styles.typeRow}>
            {requestOptions.map((type) => {
              const active = requestType === type;

              return (
                <Pressable
                  key={type}
                  onPress={() => setRequestType(type)}
                  style={[styles.typeButton, active && styles.typeButtonActive]}
                >
                  <Text
                    style={[styles.typeButtonText, active && styles.typeButtonTextActive]}
                  >
                    {type.replaceAll("_", " ")}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.label}>Reason</Text>
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="Write your reason here..."
            placeholderTextColor="#9ca3af"
            multiline
            style={styles.input}
          />

          <Pressable
            onPress={handleSubmit}
            disabled={loading}
            style={[styles.submitButton, loading && styles.submitButtonDisabled]}
          >
            <Text style={styles.submitButtonText}>
              {loading ? "Submitting..." : "Submit Request"}
            </Text>
          </Pressable>
        </View>

        <View style={styles.helpCard}>
          <Text style={styles.helpTitle}>Request Notes</Text>
          <Text style={styles.helpText}>• Leave is for time away from work.</Text>
          <Text style={styles.helpText}>• Overtime is for extra approved work hours.</Text>
          <Text style={styles.helpText}>• Late clock-in explains delayed arrival.</Text>
          <Text style={styles.helpText}>• Early clock-out explains leaving before time.</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
    backgroundColor: "#f3f4f8",
  },
  container: {
    padding: 16,
    paddingBottom: 120,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e6e8ef",
  },
  title: {
    fontSize: 24,
    fontWeight: "900",
    color: "#0f172a",
  },
  subtitle: {
    marginTop: 8,
    marginBottom: 18,
    fontSize: 14,
    lineHeight: 22,
    color: "#6b7280",
    fontWeight: "500",
  },
  label: {
    fontSize: 14,
    fontWeight: "800",
    color: "#111827",
    marginBottom: 8,
  },
  typeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 18,
  },
  typeButton: {
    backgroundColor: "#eef1f5",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  typeButtonActive: {
    backgroundColor: "#081633",
  },
  typeButtonText: {
    color: "#111827",
    fontSize: 12,
    fontWeight: "800",
    textTransform: "capitalize",
  },
  typeButtonTextActive: {
    color: "#ffffff",
  },
  input: {
    minHeight: 140,
    backgroundColor: "#f8fafc",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    fontSize: 15,
    color: "#111827",
    textAlignVertical: "top",
    marginBottom: 18,
  },
  submitButton: {
    backgroundColor: "#081633",
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  submitButtonDisabled: {
    opacity: 0.7,
  },
  submitButtonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "900",
  },
  helpCard: {
    marginTop: 14,
    backgroundColor: "#ffffff",
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e6e8ef",
  },
  helpTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 10,
  },
  helpText: {
    fontSize: 14,
    lineHeight: 22,
    color: "#6b7280",
    marginBottom: 4,
  },
});