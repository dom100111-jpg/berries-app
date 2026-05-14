import { supabase } from "../../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type DepartmentPostRow = {
  id: string;
  department_id: string;
  author_id: string;
  type: string;
  title: string | null;
  content: string | null;
  created_at: string;
};

type DepartmentRow = {
  id: string;
  name: string;
};

const TYPES = [
  { key: "notice", label: "Notice" },
  { key: "announcement", label: "Announcement" },
  { key: "recruitment", label: "Recruitment" },
  { key: "advert", label: "Advert" },
  { key: "drive", label: "Drive" },
];

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: "#fff",
        borderRadius: 24,
        padding: 20,
        borderWidth: 1,
        borderColor: "#e5e7eb",
        marginBottom: 16,
      }}
    >
      <Text
        style={{
          fontSize: 18,
          fontWeight: "900",
          color: "#0f172a",
          marginBottom: 12,
        }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

export default function DepartmentPostsScreen() {
  const { departmentId } = useLocalSearchParams<{ departmentId: string }>();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [canPost, setCanPost] = useState(false);

  const [department, setDepartment] = useState<DepartmentRow | null>(null);
  const [posts, setPosts] = useState<DepartmentPostRow[]>([]);

  const [type, setType] = useState("notice");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");

  const [tvIndex, setTvIndex] = useState(0);
  const intervalRef = useRef<any>(null);

  const loadPosts = async () => {
    if (!departmentId) {
      setLoading(false);
      return;
    }

    try {
      const { data: deptData } = await supabase
        .from("departments")
        .select("id, name")
        .eq("id", departmentId)
        .limit(1)
        .maybeSingle();

      setDepartment(deptData ?? null);

      const { data } = await supabase
        .from("department_posts")
        .select("id, department_id, author_id, type, title, content, created_at")
        .eq("department_id", departmentId)
        .order("created_at", { ascending: false });

      setPosts(data || []);

      const { data: settings } = await supabase
        .from("department_settings")
        .select("*")
        .eq("department_id", departmentId)
        .maybeSingle();

      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;

      if (uid) {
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
        } else if (deptRole === "manager" && settings?.can_manager_post_tv) {
          allowed = true;
        } else if (deptRole === "staff" && settings?.can_staff_post_tv) {
          allowed = true;
        }

        setCanPost(allowed);
      } else {
        setCanPost(false);
      }

      setLoading(false);
    } catch (err: any) {
      Alert.alert("Error", err?.message ?? "Something went wrong.");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPosts();
  }, [departmentId]);

  const tvPosts = useMemo(() => {
    return posts.slice(0, 8);
  }, [posts]);

  useEffect(() => {
    if (!tvPosts.length) return;

    intervalRef.current = setInterval(() => {
      setTvIndex((prev) => {
        if (prev >= tvPosts.length - 1) return 0;
        return prev + 1;
      });
    }, 3500);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [tvPosts]);

  const createPost = async () => {
    if (!canPost) {
      Alert.alert(
        "No permission",
        "You do not have permission to post to this Department TV."
      );
      return;
    }

    if (!departmentId) return;

    if (!title.trim() && !content.trim()) {
      Alert.alert("Missing content", "Please enter a title or content.");
      return;
    }

    const { data: auth } = await supabase.auth.getUser();
    const uid = auth.user?.id;

    if (!uid) {
      Alert.alert("Auth error", "No logged in user found.");
      return;
    }

    setSaving(true);

    const { error } = await supabase.from("department_posts").insert({
      department_id: departmentId,
      author_id: uid,
      type,
      title: title.trim() || null,
      content: content.trim() || null,
    });

    setSaving(false);

    if (error) {
      Alert.alert("Post failed", error.message);
      return;
    }

    setTitle("");
    setContent("");
    setType("notice");
    await loadPosts();
    setTvIndex(0);
  };

  const currentTvPost =
    tvPosts.length > 0 ? tvPosts[Math.min(tvIndex, tvPosts.length - 1)] : null;

  const formatDate = (value: string) => {
    try {
      return new Date(value).toLocaleString();
    } catch {
      return value;
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
      >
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
          <Text style={{ fontWeight: "800", color: "#111827" }}>← Back</Text>
        </Pressable>

        <Text
          style={{
            fontSize: 32,
            fontWeight: "900",
            color: "#0f172a",
            textAlign: "center",
            marginBottom: 6,
          }}
        >
          {department?.name ?? "Department"}
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            textAlign: "center",
            marginBottom: 18,
          }}
        >
          Department TV
        </Text>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading department TV...
            </Text>
          </View>
        ) : (
          <>
            <View
              style={{
                backgroundColor: "#081534",
                borderRadius: 28,
                padding: 22,
                marginBottom: 18,
                minHeight: 230,
                justifyContent: "space-between",
              }}
            >
              <View>
                <Text
                  style={{
                    color: "#cbd5e1",
                    fontSize: 13,
                    fontWeight: "800",
                    marginBottom: 10,
                    letterSpacing: 0.6,
                  }}
                >
                  DEPARTMENT TV
                </Text>

                {currentTvPost ? (
                  <>
                    <View
                      style={{
                        alignSelf: "flex-start",
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        borderRadius: 999,
                        backgroundColor: "#1e293b",
                        marginBottom: 14,
                      }}
                    >
                      <Text
                        style={{
                          color: "#fff",
                          fontSize: 12,
                          fontWeight: "900",
                        }}
                      >
                        {currentTvPost.type.toUpperCase()}
                      </Text>
                    </View>

                    <Text
                      style={{
                        color: "#fff",
                        fontSize: 28,
                        fontWeight: "900",
                        marginBottom: 12,
                      }}
                    >
                      {currentTvPost.title || "Untitled update"}
                    </Text>

                    <Text
                      style={{
                        color: "#dbeafe",
                        fontSize: 16,
                        lineHeight: 24,
                      }}
                    >
                      {currentTvPost.content || "No content"}
                    </Text>
                  </>
                ) : (
                  <>
                    <Text
                      style={{
                        color: "#fff",
                        fontSize: 26,
                        fontWeight: "900",
                        marginBottom: 12,
                      }}
                    >
                      No TV posts yet
                    </Text>
                    <Text
                      style={{
                        color: "#dbeafe",
                        fontSize: 16,
                        lineHeight: 24,
                      }}
                    >
                      Add notices, announcements, adverts, recruitment posts, and department drives here.
                    </Text>
                  </>
                )}
              </View>

              <View
                style={{
                  marginTop: 18,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <Text style={{ color: "#cbd5e1", fontSize: 12 }}>
                  {currentTvPost ? formatDate(currentTvPost.created_at) : ""}
                </Text>

                <View style={{ flexDirection: "row" }}>
                  {tvPosts.map((_, index) => (
                    <View
                      key={index}
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 999,
                        backgroundColor:
                          index === tvIndex ? "#fff" : "rgba(255,255,255,0.35)",
                        marginLeft: 6,
                      }}
                    />
                  ))}
                </View>
              </View>
            </View>

            <Card title="Post to Department TV">
              <Text
                style={{
                  color: "#6b7280",
                  fontSize: 15,
                  lineHeight: 22,
                  marginBottom: 14,
                }}
              >
                Publish important things for this department. These items appear on the Department TV and in the list below.
              </Text>

              {!canPost && (
                <View
                  style={{
                    backgroundColor: "#fef2f2",
                    borderColor: "#fecaca",
                    borderWidth: 1,
                    borderRadius: 16,
                    padding: 14,
                    marginBottom: 14,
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
                    You do not have permission to post to this Department TV.
                  </Text>
                </View>
              )}

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 8, marginBottom: 10 }}
              >
                {TYPES.map((item) => {
                  const active = type === item.key;
                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => canPost && setType(item.key)}
                      style={{
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                        borderRadius: 16,
                        borderWidth: 1,
                        borderColor: active ? "#081534" : "#d1d5db",
                        backgroundColor: active ? "#081534" : "#fff",
                        marginRight: 10,
                        opacity: canPost ? 1 : 0.6,
                      }}
                    >
                      <Text
                        style={{
                          color: active ? "#fff" : "#111827",
                          fontWeight: "800",
                        }}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <TextInput
                placeholder="Title"
                placeholderTextColor="#9ca3af"
                value={title}
                onChangeText={setTitle}
                editable={canPost}
                style={{
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 16,
                  backgroundColor: "#fff",
                  fontSize: 16,
                  color: "#111827",
                  marginBottom: 12,
                  opacity: canPost ? 1 : 0.6,
                }}
              />

              <TextInput
                placeholder="Content"
                placeholderTextColor="#9ca3af"
                value={content}
                onChangeText={setContent}
                editable={canPost}
                multiline
                style={{
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 16,
                  backgroundColor: "#fff",
                  fontSize: 16,
                  color: "#111827",
                  minHeight: 110,
                  textAlignVertical: "top",
                  marginBottom: 14,
                  opacity: canPost ? 1 : 0.6,
                }}
              />

              <Pressable
                onPress={createPost}
                disabled={!canPost || saving}
                style={{
                  backgroundColor: !canPost || saving ? "#94a3b8" : "#081534",
                  borderRadius: 18,
                  paddingVertical: 16,
                  alignItems: "center",
                }}
              >
                {saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>
                    Post to Department TV
                  </Text>
                )}
              </Pressable>
            </Card>

            <Card title={`TV Feed (${posts.length})`}>
              {posts.length === 0 ? (
                <Text style={{ color: "#6b7280", fontSize: 16 }}>
                  No important department posts yet.
                </Text>
              ) : (
                posts.map((post, index) => (
                  <View
                    key={post.id}
                    style={{
                      paddingVertical: 14,
                      borderBottomWidth: index === posts.length - 1 ? 0 : 1,
                      borderBottomColor: "#eef2f7",
                    }}
                  >
                    <View
                      style={{
                        alignSelf: "flex-start",
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 999,
                        backgroundColor: "#eef2ff",
                        marginBottom: 10,
                      }}
                    >
                      <Text
                        style={{
                          color: "#081534",
                          fontSize: 12,
                          fontWeight: "900",
                        }}
                      >
                        {post.type.toUpperCase()}
                      </Text>
                    </View>

                    <Text
                      style={{
                        fontSize: 17,
                        fontWeight: "800",
                        color: "#111827",
                        marginBottom: 6,
                      }}
                    >
                      {post.title || "Untitled update"}
                    </Text>

                    <Text
                      style={{
                        color: "#4b5563",
                        fontSize: 15,
                        lineHeight: 22,
                      }}
                    >
                      {post.content || "No content"}
                    </Text>

                    <Text
                      style={{
                        marginTop: 8,
                        color: "#9ca3af",
                        fontSize: 12,
                      }}
                    >
                      {formatDate(post.created_at)}
                    </Text>
                  </View>
                ))
              )}
            </Card>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}