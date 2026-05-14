import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
  TextInput,
  Image,
  Modal,
  Alert,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type Session = {
  id: string;
  user_id: string;
  work_date: string;
  clock_in_at: string;
  clock_out_at: string | null;
  review_status: "pending" | "approved" | "rejected";
  clock_in_selfie_url?: string | null;
  notes?: string | null;
  review_note?: string | null;
  profiles?: {
    full_name?: string;
    avatar_url?: string;
  };
};

export default function ReviewAttendanceScreen() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Session | null>(null);
  const [note, setNote] = useState("");

  const loadData = async () => {
    setLoading(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const { data: memberRow } = await supabase
        .from("company_members")
        .select("company_id")
        .eq("user_id", user.id)
        .single();

      if (!memberRow) return;

      // -------------------------------------------------------
      // STEP 1: Fetch sessions WITHOUT the profiles join.
      // This avoids the PGRST200 foreign key relationship error.
      // -------------------------------------------------------
      const { data: sessionData, error: sessionError } = await supabase
        .from("work_attendance_sessions")
        .select(
          `
          id,
          user_id,
          work_date,
          clock_in_at,
          clock_out_at,
          review_status,
          clock_in_selfie_url,
          notes,
          review_note
        `
        )
        .eq("company_id", memberRow.company_id)
        .order("work_date", { ascending: false });

      if (sessionError) throw sessionError;
      if (!sessionData || sessionData.length === 0) {
        setSessions([]);
        return;
      }

      // -------------------------------------------------------
      // STEP 2: Collect unique user_ids from the sessions,
      // then fetch their profiles in a single separate query.
      // -------------------------------------------------------
      const uniqueUserIds = [
        ...new Set(sessionData.map((s: any) => s.user_id)),
      ];

      const { data: profilesData, error: profilesError } = await supabase
        .from("profiles")
        .select("id, full_name, avatar_url")
        .in("id", uniqueUserIds);

      if (profilesError) {
        // Profiles fetch failed — we still show sessions, just without names.
        console.warn("Could not load profiles:", profilesError.message);
      }

      // -------------------------------------------------------
      // STEP 3: Build a lookup map and merge profiles into sessions.
      // -------------------------------------------------------
      const profileMap: Record<
        string,
        { full_name?: string; avatar_url?: string }
      > = {};

      if (profilesData) {
        profilesData.forEach((p: any) => {
          profileMap[p.id] = {
            full_name: p.full_name,
            avatar_url: p.avatar_url,
          };
        });
      }

      const merged: Session[] = sessionData.map((s: any) => ({
        ...s,
        profiles: profileMap[s.user_id] || {},
      }));

      setSessions(merged);
    } catch (err: any) {
      console.error(err);
      Alert.alert("Error", "Could not load attendance data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleReview = async (status: "approved" | "rejected") => {
    if (!selected) return;

    try {
      const { error } = await supabase
        .from("work_attendance_sessions")
        .update({
          review_status: status,
          review_note: note,
        })
        .eq("id", selected.id);

      if (error) throw error;

      Alert.alert("Success", `Request ${status} successfully.`);
      setSelected(null);
      setNote("");
      loadData();
    } catch (err) {
      Alert.alert("Error", "Failed to update review status.");
    }
  };

  const filtered = sessions.filter((s) =>
    (s.profiles?.full_name || "")
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f9fafb" }}>
      <ScrollView contentContainerStyle={{ padding: 12 }}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backText}>{">"}</Text>
        </Pressable>

        <Text style={styles.headerTitle}>Attendance Review</Text>

        <TextInput
          placeholder="Search employee..."
          value={search}
          onChangeText={setSearch}
          style={styles.searchInput}
        />

        {loading ? (
          <ActivityIndicator
            color="#111827"
            size="large"
            style={{ marginTop: 20 }}
          />
        ) : (
          <View>
            {filtered.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>No requests currently.</Text>
              </View>
            ) : (
              <View style={styles.gridContainer}>
                {filtered.map((s) => (
                  <Pressable
                    key={s.id}
                    onPress={() => {
                      setSelected(s);
                      setNote(s.review_note || "");
                    }}
                    style={[
                      styles.smallCard,
                      {
                        borderColor:
                          s.review_status === "pending"
                            ? "#e5e7eb"
                            : s.review_status === "approved"
                            ? "#10b981"
                            : "#ef4444",
                      },
                    ]}
                  >
                    <Image
                      source={{
                        uri:
                          s.profiles?.avatar_url ||
                          "https://ui-avatars.com/api/?name=" +
                            encodeURIComponent(
                              s.profiles?.full_name || "User"
                            ),
                      }}
                      style={styles.cardAvatar}
                    />
                    <Text numberOfLines={1} style={styles.cardName}>
                      {s.profiles?.full_name || "User"}
                    </Text>
                    <Text style={styles.cardDate}>{s.work_date}</Text>

                    <View
                      style={[
                        styles.statusTag,
                        {
                          backgroundColor:
                            s.review_status === "pending"
                              ? "#6b7280"
                              : s.review_status === "approved"
                              ? "#10b981"
                              : "#ef4444",
                        },
                      ]}
                    >
                      <Text style={styles.statusText}>
                        {s.review_status.toUpperCase()}
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      <Modal visible={!!selected} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={{ alignItems: "center", marginBottom: 15 }}>
              <Image
                source={{
                  uri:
                    selected?.profiles?.avatar_url ||
                    "https://via.placeholder.com/60",
                }}
                style={styles.modalAvatar}
              />
              <Text style={styles.modalName}>
                {selected?.profiles?.full_name}
              </Text>
              <Text style={{ color: "#6b7280" }}>
                Date: {selected?.work_date}
              </Text>
            </View>

            <View style={styles.timeInfoRow}>
              <View>
                <Text style={styles.label}>Clock In</Text>
                <Text style={styles.timeValue}>
                  {selected?.clock_in_at
                    ? new Date(selected.clock_in_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "--:--"}
                </Text>
              </View>
              <View>
                <Text style={styles.label}>Clock Out</Text>
                <Text style={styles.timeValue}>
                  {selected?.clock_out_at
                    ? new Date(selected.clock_out_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "Active"}
                </Text>
              </View>
            </View>

            {selected?.notes && (
              <View style={styles.notesContainer}>
                <Text style={styles.notesText}>{selected.notes}</Text>
              </View>
            )}

            {selected?.clock_in_selfie_url && (
              <Image
                source={{
                  uri: selected.clock_in_selfie_url.startsWith("http")
                    ? selected.clock_in_selfie_url
                    : `https://[YOUR_SUPABASE_PROJECT_ID].supabase.co/storage/v1/object/public/work-clock-selfies/${selected.clock_in_selfie_url}`,
                }}
                style={styles.proofImage}
              />
            )}

            <Text style={[styles.label, { marginTop: 10 }]}>
              Manager's Review Note
            </Text>
            <TextInput
              placeholder="Add a reason for approval/rejection..."
              value={note}
              onChangeText={setNote}
              multiline
              style={styles.noteInput}
            />

            <View style={styles.actionRow}>
              <Pressable
                onPress={() => handleReview("rejected")}
                style={[styles.btn, { backgroundColor: "#ef4444" }]}
              >
                <Text style={styles.btnText}>Reject</Text>
              </Pressable>
              <Pressable
                onPress={() => handleReview("approved")}
                style={[styles.btn, { backgroundColor: "#10b981" }]}
              >
                <Text style={styles.btnText}>Approve</Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => setSelected(null)}
              style={styles.closeBtn}
            >
              <Text style={{ color: "#374151", fontWeight: "700" }}>
                Cancel
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  backButton: {
    alignSelf: "flex-start",
    padding: 10,
    marginBottom: 5,
  },
  backText: {
    fontSize: 24,
    fontWeight: "900",
    color: "#111827",
    transform: [{ rotate: "180deg" }],
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: "900",
    textAlign: "center",
    marginBottom: 15,
    color: "#111827",
  },
  searchInput: {
    backgroundColor: "#fff",
    borderRadius: 12,
    paddingHorizontal: 15,
    paddingVertical: 10,
    marginBottom: 15,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  emptyContainer: {
    marginTop: 50,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: {
    fontSize: 16,
    color: "#6b7280",
    fontWeight: "700",
  },
  gridContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-start",
  },
  smallCard: {
    width: "31%",
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 8,
    marginBottom: 10,
    marginRight: "2%",
    borderWidth: 1.5,
    alignItems: "center",
  },
  cardAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    marginBottom: 6,
  },
  cardName: {
    fontSize: 10,
    fontWeight: "900",
    color: "#111827",
    textAlign: "center",
  },
  cardDate: {
    fontSize: 8,
    color: "#9ca3af",
    marginBottom: 4,
  },
  statusTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusText: {
    fontSize: 7,
    color: "#fff",
    fontWeight: "900",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "center",
    padding: 20,
  },
  modalContent: {
    backgroundColor: "#fff",
    borderRadius: 24,
    padding: 24,
  },
  modalAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    marginBottom: 10,
  },
  modalName: {
    fontWeight: "900",
    fontSize: 20,
    color: "#111827",
  },
  timeInfoRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    backgroundColor: "#f3f4f6",
    padding: 15,
    borderRadius: 15,
    marginVertical: 10,
  },
  label: {
    fontSize: 12,
    color: "#6b7280",
    fontWeight: "700",
    marginBottom: 2,
  },
  timeValue: {
    fontSize: 16,
    fontWeight: "800",
    color: "#111827",
  },
  notesContainer: {
    backgroundColor: "#fffbeb",
    padding: 10,
    borderRadius: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#fef3c7",
  },
  notesText: {
    fontSize: 12,
    color: "#92400e",
    fontWeight: "700",
    textAlign: "center",
  },
  proofImage: {
    width: "100%",
    height: 150,
    borderRadius: 15,
    marginTop: 5,
    backgroundColor: "#eee",
  },
  noteInput: {
    backgroundColor: "#f9fafb",
    borderRadius: 12,
    padding: 12,
    minHeight: 80,
    textAlignVertical: "top",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginTop: 5,
  },
  actionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 20,
  },
  btn: {
    flex: 0.48,
    padding: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  btnText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 16,
  },
  closeBtn: {
    marginTop: 15,
    alignItems: "center",
    padding: 10,
  },
});
