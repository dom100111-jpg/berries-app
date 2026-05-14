import { supabase } from "../../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type DepartmentRow = {
  id: string;
  company_id: string;
  name: string;
};

type DepartmentMessageRow = {
  id: string;
  department_id: string;
  sender_id: string;
  text: string | null;
  created_at: string;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

export default function DepartmentChatScreen() {
  const { departmentId } = useLocalSearchParams<{ departmentId: string }>();

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [canChat, setCanChat] = useState(false);

  const [currentUserId, setCurrentUserId] = useState("");
  const [department, setDepartment] = useState<DepartmentRow | null>(null);
  const [messages, setMessages] = useState<DepartmentMessageRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>(
    {}
  );
  const [text, setText] = useState("");
  const [errorText, setErrorText] = useState("");

  const scrollRef = useRef<ScrollView | null>(null);

  const sortedMessages = useMemo(() => {
    return [...messages].sort(
      (a, b) =>
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
  }, [messages]);

  const loadChat = async () => {
    if (!departmentId) {
      setErrorText("Missing department ID.");
      setLoading(false);
      return;
    }

    try {
      setErrorText("");

      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        return;
      }

      const uid = authData.user?.id;
      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false);
        return;
      }

      setCurrentUserId(uid);

      const { data: deptData, error: deptError } = await supabase
        .from("departments")
        .select("id, company_id, name")
        .eq("id", departmentId)
        .limit(1)
        .maybeSingle();

      if (deptError) {
        setErrorText(`Department error: ${deptError.message}`);
        setLoading(false);
        return;
      }

      if (!deptData) {
        setErrorText("Department not found.");
        setLoading(false);
        return;
      }

      setDepartment(deptData);

      const { data: msgData, error: msgError } = await supabase
        .from("department_messages")
        .select("id, department_id, sender_id, text, created_at")
        .eq("department_id", departmentId)
        .order("created_at", { ascending: true });

      if (msgError) {
        setErrorText(`Messages error: ${msgError.message}`);
        setLoading(false);
        return;
      }

      const safeMessages = msgData ?? [];
      setMessages(safeMessages);

      const senderIds = [...new Set(safeMessages.map((m) => m.sender_id))];

      if (senderIds.length > 0) {
        const { data: profileData } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", senderIds);

        const map: Record<string, ProfileRow> = {};
        for (const row of profileData ?? []) {
          map[row.id] = row;
        }
        setProfilesById(map);
      } else {
        setProfilesById({});
      }

      // permission logic
      const { data: settings } = await supabase
        .from("department_settings")
        .select("*")
        .eq("department_id", departmentId)
        .maybeSingle();

      const { data: deptMember } = await supabase
        .from("department_members")
        .select("role")
        .eq("department_id", departmentId)
        .eq("user_id", uid)
        .maybeSingle();

      const { data: companyMember } = await supabase
        .from("company_members")
        .select("role")
        .eq("user_id", uid)
        .maybeSingle();

      const companyRole = companyMember?.role?.toLowerCase() || "";
      const deptRole = deptMember?.role?.toLowerCase() || "";

      let allowed = false;

      if (["ceo", "director", "admin", "owner"].includes(companyRole)) {
        allowed = true;
      } else if (deptRole === "manager" && settings?.can_manager_chat) {
        allowed = true;
      } else if (deptRole === "staff" && settings?.can_staff_chat) {
        allowed = true;
      }

      setCanChat(allowed);

      setLoading(false);

      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: false });
      }, 100);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadChat();
  }, [departmentId]);

  useEffect(() => {
    if (!departmentId) return;

    const channel = supabase
      .channel(`department-chat-${departmentId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "department_messages",
          filter: `department_id=eq.${departmentId}`,
        },
        async (payload) => {
          const newMessage = payload.new as DepartmentMessageRow;

          setMessages((prev) => {
            const exists = prev.some((m) => m.id === newMessage.id);
            if (exists) return prev;
            return [...prev, newMessage];
          });

          if (!profilesById[newMessage.sender_id]) {
            const { data: profileData } = await supabase
              .from("profiles")
              .select("id, full_name")
              .eq("id", newMessage.sender_id)
              .limit(1)
              .maybeSingle();

            if (profileData) {
              setProfilesById((prev) => ({
                ...prev,
                [profileData.id]: profileData,
              }));
            }
          }

          setTimeout(() => {
            scrollRef.current?.scrollToEnd({ animated: true });
          }, 100);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [departmentId, profilesById]);

  const sendMessage = async () => {
    if (!canChat) {
      setErrorText("You do not have permission to chat in this department.");
      return;
    }

    const trimmed = text.trim();

    if (!departmentId || !currentUserId) return;
    if (!trimmed) return;

    try {
      setSending(true);

      const { error } = await supabase.from("department_messages").insert({
        department_id: departmentId,
        sender_id: currentUserId,
        text: trimmed,
      });

      setSending(false);

      if (error) {
        setErrorText(error.message);
        return;
      }

      setText("");
      Keyboard.dismiss();

      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 100);
    } catch (err: any) {
      setSending(false);
      setErrorText(err?.message ?? "Failed to send message.");
    }
  };

  const formatTime = (value: string) => {
    try {
      return new Date(value).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "";
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 24}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <View style={{ flex: 1 }}>
            <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
              <Pressable
                onPress={() => {
                  if (router.canGoBack()) router.back();
                  else {
                    router.replace({
                      pathname: "/company-stack/department/[departmentId]",
                      params: { departmentId: departmentId ?? "" },
                    });
                  }
                }}
                style={{
                  alignSelf: "flex-start",
                  marginBottom: 16,
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: 14,
                  backgroundColor: "#fff",
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                }}
              >
                <Text style={{ fontWeight: "800", color: "#111827" }}>
                  ← Back
                </Text>
              </Pressable>

              <Text
                style={{
                  fontSize: 30,
                  fontWeight: "900",
                  color: "#0f172a",
                  textAlign: "center",
                }}
              >
                {department?.name ?? "Department"}
              </Text>

              <Text
                style={{
                  fontSize: 15,
                  color: "#6b7280",
                  textAlign: "center",
                  marginTop: 6,
                  marginBottom: 14,
                }}
              >
                Department Chat
              </Text>
            </View>

            {loading ? (
              <View
                style={{
                  flex: 1,
                  alignItems: "center",
                  justifyContent: "center",
                  paddingHorizontal: 20,
                }}
              >
                <ActivityIndicator />
                <Text style={{ marginTop: 10, color: "#6b7280" }}>
                  Loading chat...
                </Text>
              </View>
            ) : (
              <>
                <ScrollView
                  ref={scrollRef}
                  style={{ flex: 1 }}
                  contentContainerStyle={{
                    paddingHorizontal: 20,
                    paddingBottom: 20,
                  }}
                  showsVerticalScrollIndicator={false}
                  onContentSizeChange={() =>
                    scrollRef.current?.scrollToEnd({ animated: true })
                  }
                >
                  {!canChat && (
                    <View
                      style={{
                        marginTop: 8,
                        marginBottom: 14,
                        backgroundColor: "#fef2f2",
                        borderColor: "#fecaca",
                        borderWidth: 1,
                        borderRadius: 18,
                        padding: 14,
                      }}
                    >
                      <Text
                        style={{
                          color: "#b91c1c",
                          fontWeight: "800",
                          marginBottom: 4,
                        }}
                      >
                        No permission
                      </Text>
                      <Text style={{ color: "#7f1d1d", lineHeight: 20 }}>
                        You do not have permission to chat in this department.
                      </Text>
                    </View>
                  )}

                  {sortedMessages.length === 0 ? (
                    <View
                      style={{
                        marginTop: 16,
                        backgroundColor: "#fff",
                        borderRadius: 24,
                        padding: 20,
                        borderWidth: 1,
                        borderColor: "#e5e7eb",
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 18,
                          fontWeight: "900",
                          color: "#0f172a",
                          marginBottom: 8,
                        }}
                      >
                        No messages yet
                      </Text>
                      <Text style={{ color: "#6b7280", fontSize: 16 }}>
                        Start the department conversation.
                      </Text>
                    </View>
                  ) : (
                    sortedMessages.map((msg) => {
                      const mine = msg.sender_id === currentUserId;
                      const senderName =
                        profilesById[msg.sender_id]?.full_name || "Unknown";

                      return (
                        <View
                          key={msg.id}
                          style={{
                            alignSelf: mine ? "flex-end" : "flex-start",
                            maxWidth: "82%",
                            marginBottom: 12,
                          }}
                        >
                          {!mine && (
                            <Text
                              style={{
                                marginBottom: 4,
                                marginLeft: 6,
                                color: "#6b7280",
                                fontSize: 12,
                                fontWeight: "700",
                              }}
                            >
                              {senderName}
                            </Text>
                          )}

                          <View
                            style={{
                              backgroundColor: mine ? "#081534" : "#fff",
                              borderRadius: 20,
                              paddingHorizontal: 14,
                              paddingVertical: 12,
                              borderWidth: mine ? 0 : 1,
                              borderColor: "#e5e7eb",
                            }}
                          >
                            <Text
                              style={{
                                color: mine ? "#fff" : "#111827",
                                fontSize: 16,
                                lineHeight: 22,
                              }}
                            >
                              {msg.text ?? ""}
                            </Text>
                          </View>

                          <Text
                            style={{
                              marginTop: 4,
                              marginHorizontal: 6,
                              color: "#9ca3af",
                              fontSize: 11,
                              textAlign: mine ? "right" : "left",
                            }}
                          >
                            {formatTime(msg.created_at)}
                          </Text>
                        </View>
                      );
                    })
                  )}

                  {!!errorText && (
                    <View
                      style={{
                        marginTop: 6,
                        backgroundColor: "#fef2f2",
                        borderColor: "#fecaca",
                        borderWidth: 1,
                        borderRadius: 18,
                        padding: 14,
                      }}
                    >
                      <Text
                        style={{
                          color: "#b91c1c",
                          fontWeight: "800",
                          marginBottom: 4,
                        }}
                      >
                        Error
                      </Text>
                      <Text style={{ color: "#7f1d1d" }}>{errorText}</Text>
                    </View>
                  )}
                </ScrollView>

                <View
                  style={{
                    paddingHorizontal: 16,
                    paddingTop: 10,
                    paddingBottom: Platform.OS === "ios" ? 14 : 12,
                    borderTopWidth: 1,
                    borderTopColor: "#e5e7eb",
                    backgroundColor: "#f3f4f6",
                  }}
                >
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "flex-end",
                      gap: 10,
                    }}
                  >
                    <TextInput
                      value={text}
                      onChangeText={setText}
                      placeholder={
                        canChat
                          ? "Type a department message..."
                          : "Chat disabled for your role"
                      }
                      placeholderTextColor="#9ca3af"
                      multiline
                      editable={canChat}
                      style={{
                        flex: 1,
                        minHeight: 52,
                        maxHeight: 120,
                        backgroundColor: "#fff",
                        borderRadius: 18,
                        borderWidth: 1,
                        borderColor: "#d1d5db",
                        paddingHorizontal: 16,
                        paddingVertical: 14,
                        color: "#111827",
                        fontSize: 16,
                        textAlignVertical: "top",
                        opacity: canChat ? 1 : 0.6,
                      }}
                    />

                    <Pressable
                      onPress={sendMessage}
                      disabled={!canChat || sending || !text.trim()}
                      style={{
                        backgroundColor:
                          !canChat || sending || !text.trim()
                            ? "#94a3b8"
                            : "#081534",
                        borderRadius: 18,
                        paddingHorizontal: 18,
                        paddingVertical: 16,
                      }}
                    >
                      <Text
                        style={{
                          color: "#fff",
                          fontWeight: "900",
                          fontSize: 15,
                        }}
                      >
                        Send
                      </Text>
                    </Pressable>
                  </View>
                </View>
              </>
            )}
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}