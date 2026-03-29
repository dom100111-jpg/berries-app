const fs = require("fs");
const path = require("path");

const root = process.cwd();

const files = [
  "app/_layout.tsx",
  "app/index.tsx",
  "app/welcome.tsx",

  "app/auth/_layout.tsx",
  "app/auth/login.tsx",
  "app/auth/signup.tsx",
  "app/auth/forgot-password.tsx",

  "app/(tabs)/_layout.tsx",
  "app/(tabs)/mall.tsx",
  "app/(tabs)/public.tsx",
  "app/(tabs)/feed.tsx",
  "app/(tabs)/discover.tsx",
  "app/(tabs)/me.tsx",

  "app/rooms/index.tsx",

  "app/rooms/work/_layout.tsx",
  "app/rooms/work/index.tsx",
  "app/rooms/work/navigation.tsx",
  "app/rooms/work/profile.tsx",
  "app/rooms/work/reports.tsx",
  "app/rooms/work/payroll.tsx",
  "app/rooms/work/pay-settings.tsx",
  "app/rooms/work/announcements.tsx",
  "app/rooms/work/notice-board.tsx",
  "app/rooms/work/leave.tsx",

  "app/rooms/work/company/index.tsx",
  "app/rooms/work/company/create.tsx",
  "app/rooms/work/company/join.tsx",
  "app/rooms/work/company/requests.tsx",

  "app/rooms/work/my/index.tsx",
  "app/rooms/work/my/list.tsx",
  "app/rooms/work/my/request.tsx",
  "app/rooms/work/my/attendance.tsx",
  "app/rooms/work/my/schedule.tsx",
  "app/rooms/work/my/payslip.tsx",
  "app/rooms/work/my/tasks.tsx",
  "app/rooms/work/my/profile.tsx",

  "app/rooms/work/department/index.tsx",
  "app/rooms/work/department/navigation.tsx",
  "app/rooms/work/department/notices.tsx",
  "app/rooms/work/department/tasks.tsx",
  "app/rooms/work/department/chat.tsx",
  "app/rooms/work/department/task-detail.tsx",
  "app/rooms/work/department/task-chat.tsx",

  "app/rooms/work/admin/index.tsx",

  "app/rooms/work/clock/index.tsx",
  "app/rooms/work/clock/history.tsx",
  "app/rooms/work/clock/settings.tsx",

  "app/rooms/dating/_layout.tsx",
  "app/rooms/dating/index.tsx",
  "app/rooms/dating/discover.tsx",
  "app/rooms/dating/matches.tsx",
  "app/rooms/dating/likes.tsx",
  "app/rooms/dating/profile.tsx",
  "app/rooms/dating/chat/[matchId].tsx",

  "app/rooms/transit/_layout.tsx",
  "app/rooms/transit/index.tsx",
  "app/rooms/transit/trips.tsx",
  "app/rooms/transit/documents.tsx",
  "app/rooms/transit/history.tsx",
  "app/rooms/transit/review.tsx",
  "app/rooms/transit/scanner.tsx",
  "app/rooms/transit/pass/[token].tsx",

  "components/ScreenShell.tsx",
  "components/RouteCard.tsx",
  "components/Protected.tsx",

  "src/lib/supabase.ts",
  "src/context/WorkContext.tsx",
  "src/hooks/useWorkAuth.ts",
  "src/hooks/useWorkMembership.ts",
  "src/services/work/company.ts",
  "src/services/work/departments.ts",
  "src/services/work/requests.ts",
  "src/services/work/tasks.ts",
  "src/services/work/attendance.ts",
  "src/services/work/payroll.ts",
  "src/types/work.ts",
];

function ensureDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

function titleFromFile(file) {
  return file
    .replace(/^app\//, "")
    .replace(/^src\//, "")
    .replace(/^components\//, "")
    .replace(/\.tsx?$/, "")
    .replace(/\[([^\]]+)\]/g, ":$1")
    .split("/")
    .map((part) =>
      part.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
    )
    .join(" / ");
}

function placeholderScreen(file) {
  const title = titleFromFile(file);
  return `import React from "react";
import { StyleSheet, Text, View } from "react-native";

export default function Screen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>${title}</Text>
      <Text style={styles.subtitle}>Placeholder screen created automatically.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f3f4f8",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
    color: "#0f172a",
    textAlign: "center",
  },
  subtitle: {
    marginTop: 10,
    fontSize: 15,
    color: "#6b7280",
    textAlign: "center",
  },
});
`;
}

function content(file) {
  if (file === "app/_layout.tsx") {
    return `import React from "react";
import { Stack } from "expo-router";

export default function RootLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
`;
  }

  if (file === "app/index.tsx") {
    return `import React from "react";
import { Redirect } from "expo-router";

export default function IndexScreen() {
  return <Redirect href="/welcome" />;
}
`;
  }

  if (file === "app/welcome.tsx") {
    return `import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";

export default function WelcomeScreen() {
  const router = useRouter();

  return (
    <View style={styles.container}>
      <Text style={styles.logo}>🍓</Text>
      <Text style={styles.title}>Welcome to Berries</Text>
      <Text style={styles.subtitle}>Recovered app shell</Text>

      <Pressable style={styles.button} onPress={() => router.push("/auth/login")}>
        <Text style={styles.buttonText}>Login</Text>
      </Pressable>

      <Pressable style={styles.button} onPress={() => router.push("/auth/signup")}>
        <Text style={styles.buttonText}>Create Account</Text>
      </Pressable>

      <Pressable style={styles.button} onPress={() => router.push("/(tabs)/mall")}>
        <Text style={styles.buttonText}>Enter App</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f3f4f8",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  logo: {
    fontSize: 64,
    marginBottom: 8,
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: "#0f172a",
    textAlign: "center",
  },
  subtitle: {
    marginTop: 8,
    marginBottom: 24,
    fontSize: 15,
    color: "#6b7280",
  },
  button: {
    width: "100%",
    maxWidth: 320,
    backgroundColor: "#081633",
    borderRadius: 14,
    paddingVertical: 14,
    marginBottom: 12,
    alignItems: "center",
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
  },
});
`;
  }

  if (file === "app/auth/_layout.tsx" || file === "app/rooms/work/_layout.tsx" || file === "app/rooms/dating/_layout.tsx" || file === "app/rooms/transit/_layout.tsx") {
    return `import React from "react";
import { Stack } from "expo-router";

export default function Layout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
`;
  }

  if (file === "app/(tabs)/_layout.tsx") {
    return `import React from "react";
import { Tabs } from "expo-router";

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="public" options={{ title: "Public" }} />
      <Tabs.Screen name="mall" options={{ title: "Mall" }} />
      <Tabs.Screen name="feed" options={{ title: "Feed" }} />
      <Tabs.Screen name="discover" options={{ title: "Discover" }} />
      <Tabs.Screen name="me" options={{ title: "Me" }} />
    </Tabs>
  );
}
`;
  }

  if (file === "app/(tabs)/mall.tsx") {
    return `import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";

export default function MallScreen() {
  const router = useRouter();

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Mall</Text>
      <Text style={styles.subtitle}>Choose a room</Text>

      <Pressable style={styles.card} onPress={() => router.push("/rooms/work")}>
        <Text style={styles.cardTitle}>Work Room</Text>
        <Text style={styles.cardText}>Company, departments, staff, tasks</Text>
      </Pressable>

      <Pressable style={styles.card} onPress={() => router.push("/rooms/dating")}>
        <Text style={styles.cardTitle}>Dating Room</Text>
        <Text style={styles.cardText}>Discover, matches, chats</Text>
      </Pressable>

      <Pressable style={styles.card} onPress={() => router.push("/rooms/transit")}>
        <Text style={styles.cardTitle}>Transit Room</Text>
        <Text style={styles.cardText}>Trips, documents, QR, scanner</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    backgroundColor: "#f3f4f8",
    minHeight: "100%",
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: "#0f172a",
  },
  subtitle: {
    marginTop: 8,
    marginBottom: 18,
    color: "#6b7280",
    fontSize: 15,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0f172a",
  },
  cardText: {
    marginTop: 6,
    fontSize: 14,
    color: "#6b7280",
  },
});
`;
  }

  if (file === "app/rooms/work/index.tsx") {
    return `import React from "react";
import { Redirect } from "expo-router";

export default function WorkIndexScreen() {
  return <Redirect href="/rooms/work/company" />;
}
`;
  }

  if (file === "app/rooms/work/company/index.tsx") {
    return `import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";

export default function WorkCompanyIndexScreen() {
  const router = useRouter();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Work Company Entry</Text>
      <Text style={styles.subtitle}>Start with company before anything else</Text>

      <Pressable style={styles.button} onPress={() => router.push("/rooms/work/company/create")}>
        <Text style={styles.buttonText}>Create Company</Text>
      </Pressable>

      <Pressable style={styles.button} onPress={() => router.push("/rooms/work/company/join")}>
        <Text style={styles.buttonText}>Join Company</Text>
      </Pressable>

      <Pressable style={styles.button} onPress={() => router.push("/rooms/work/navigation")}>
        <Text style={styles.buttonText}>Open Work Shell</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f3f4f8",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    color: "#0f172a",
    textAlign: "center",
  },
  subtitle: {
    marginTop: 8,
    marginBottom: 24,
    color: "#6b7280",
    fontSize: 15,
    textAlign: "center",
  },
  button: {
    width: "100%",
    maxWidth: 320,
    backgroundColor: "#081633",
    borderRadius: 14,
    paddingVertical: 14,
    marginBottom: 12,
    alignItems: "center",
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
  },
});
`;
  }

  if (file === "app/rooms/work/navigation.tsx") {
    return `import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";

export default function WorkNavigationScreen() {
  const router = useRouter();

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Berries Work</Text>
      <Text style={styles.subtitle}>Recovered navigation shell</Text>

      <Pressable style={styles.card} onPress={() => router.push("/rooms/work/company")}>
        <Text style={styles.cardTitle}>Company</Text>
        <Text style={styles.cardText}>Create, join, and manage company flow</Text>
      </Pressable>

      <Pressable style={styles.card} onPress={() => router.push("/rooms/work/my/list")}>
        <Text style={styles.cardTitle}>My Requests</Text>
        <Text style={styles.cardText}>Open request list</Text>
      </Pressable>

      <Pressable style={styles.card} onPress={() => router.push("/rooms/work/department")}>
        <Text style={styles.cardTitle}>Department</Text>
        <Text style={styles.cardText}>Department area placeholder</Text>
      </Pressable>

      <Pressable style={styles.card} onPress={() => router.push("/rooms/work/clock")}>
        <Text style={styles.cardTitle}>Clock</Text>
        <Text style={styles.cardText}>Attendance and clock area</Text>
      </Pressable>

      <Pressable style={styles.card} onPress={() => router.push("/rooms/work/payroll")}>
        <Text style={styles.cardTitle}>Payroll</Text>
        <Text style={styles.cardText}>Payroll area placeholder</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    backgroundColor: "#f3f4f8",
    minHeight: "100%",
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: "#0f172a",
  },
  subtitle: {
    marginTop: 8,
    marginBottom: 18,
    color: "#6b7280",
    fontSize: 15,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0f172a",
  },
  cardText: {
    marginTop: 6,
    fontSize: 14,
    color: "#6b7280",
  },
});
`;
  }

  if (file === "app/rooms/dating/index.tsx") {
    return `import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";

export default function DatingIndexScreen() {
  const router = useRouter();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Dating Room</Text>

      <Pressable style={styles.button} onPress={() => router.push("/rooms/dating/discover")}>
        <Text style={styles.buttonText}>Discover</Text>
      </Pressable>

      <Pressable style={styles.button} onPress={() => router.push("/rooms/dating/matches")}>
        <Text style={styles.buttonText}>Matches</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f3f4f8",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 20,
  },
  button: {
    width: "100%",
    maxWidth: 320,
    backgroundColor: "#081633",
    borderRadius: 14,
    paddingVertical: 14,
    marginBottom: 12,
    alignItems: "center",
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
  },
});
`;
  }

  if (file === "app/rooms/transit/index.tsx") {
    return `import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";

export default function TransitIndexScreen() {
  const router = useRouter();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Transit Room</Text>

      <Pressable style={styles.button} onPress={() => router.push("/rooms/transit/trips")}>
        <Text style={styles.buttonText}>Trips</Text>
      </Pressable>

      <Pressable style={styles.button} onPress={() => router.push("/rooms/transit/scanner")}>
        <Text style={styles.buttonText}>Scanner</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f3f4f8",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 20,
  },
  button: {
    width: "100%",
    maxWidth: 320,
    backgroundColor: "#081633",
    borderRadius: 14,
    paddingVertical: 14,
    marginBottom: 12,
    alignItems: "center",
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
  },
});
`;
  }

  if (file === "components/ScreenShell.tsx") {
    return `import React from "react";
import { SafeAreaView, StyleSheet, View } from "react-native";

export default function ScreenShell({ children }: { children: React.ReactNode }) {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#f3f4f8",
  },
  container: {
    flex: 1,
    backgroundColor: "#f3f4f8",
  },
});
`;
  }

  if (file === "components/RouteCard.tsx") {
    return `import React from "react";
import { Pressable, StyleSheet, Text } from "react-native";

export default function RouteCard({
  title,
  subtitle,
  onPress,
}: {
  title: string;
  subtitle?: string;
  onPress?: () => void;
}) {
  return (
    <Pressable style={styles.card} onPress={onPress}>
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 18,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  title: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0f172a",
  },
  subtitle: {
    marginTop: 6,
    fontSize: 14,
    color: "#6b7280",
  },
});
`;
  }

  if (file === "components/Protected.tsx") {
    return `import React from "react";
import { View } from "react-native";

export default function Protected({ children }: { children: React.ReactNode }) {
  return <View style={{ flex: 1 }}>{children}</View>;
}
`;
  }

  if (file === "src/lib/supabase.ts") {
    return `import "react-native-url-polyfill/auto";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
`;
  }

  if (file === "src/context/WorkContext.tsx") {
    return `import React, { createContext, useContext, useMemo, useState } from "react";

type WorkContextValue = {
  companyId: string | null;
  setCompanyId: (value: string | null) => void;
};

const WorkContext = createContext<WorkContextValue | undefined>(undefined);

export function WorkProvider({ children }: { children: React.ReactNode }) {
  const [companyId, setCompanyId] = useState<string | null>(null);

  const value = useMemo(() => ({ companyId, setCompanyId }), [companyId]);

  return <WorkContext.Provider value={value}>{children}</WorkContext.Provider>;
}

export function useWorkContext() {
  const context = useContext(WorkContext);
  if (!context) throw new Error("useWorkContext must be used inside WorkProvider");
  return context;
}
`;
  }

  if (file === "src/hooks/useWorkAuth.ts") {
    return `export function useWorkAuth() {
  return {
    user: null,
    loading: false,
  };
}
`;
  }

  if (file === "src/hooks/useWorkMembership.ts") {
    return `export function useWorkMembership() {
  return {
    companyId: null,
    departmentId: null,
    role: null,
    loading: false,
  };
}
`;
  }

  if (file === "src/types/work.ts") {
    return `export type WorkRole = "ceo" | "director" | "manager" | "staff" | null;

export type WorkMembership = {
  companyId: string | null;
  departmentId: string | null;
  role: WorkRole;
};
`;
  }

  if (file.startsWith("src/services/work/")) {
    return `export async function placeholderService() {
  return null;
}
`;
  }

  return placeholderScreen(file);
}

let created = 0;
let skipped = 0;

for (const relativeFile of files) {
  const fullPath = path.join(root, relativeFile);
  ensureDir(fullPath);

  if (fs.existsSync(fullPath)) {
    console.log("skipped ", relativeFile);
    skipped += 1;
    continue;
  }

  fs.writeFileSync(fullPath, content(relativeFile), "utf8");
  console.log("created ", relativeFile);
  created += 1;
}

console.log("\\ndone");
console.log("created:", created);
console.log("skipped:", skipped);
