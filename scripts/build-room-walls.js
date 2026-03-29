const fs = require("fs");
const path = require("path");

const root = process.cwd();

const files = [
  "app/rooms/index.tsx",

  "app/rooms/dating/_layout.tsx",
  "app/rooms/dating/index.tsx",
  "app/rooms/dating/discover.tsx",
  "app/rooms/dating/matches.tsx",
  "app/rooms/dating/chat.tsx",
  "app/rooms/dating/profile.tsx",

  "app/rooms/chatting/_layout.tsx",
  "app/rooms/chatting/index.tsx",
  "app/rooms/chatting/contacts.tsx",
  "app/rooms/chatting/settings.tsx",
  "app/rooms/chatting/profile.tsx",

  "app/rooms/berries-stage/_layout.tsx",
  "app/rooms/berries-stage/index.tsx",
  "app/rooms/berries-stage/live.tsx",
  "app/rooms/berries-stage/creators.tsx",

  "app/rooms/wallet/_layout.tsx",
  "app/rooms/wallet/index.tsx",

  "app/rooms/transit/_layout.tsx",
  "app/rooms/transit/index.tsx",
  "app/rooms/transit/trips.tsx",
  "app/rooms/transit/documents.tsx",
  "app/rooms/transit/history.tsx",
  "app/rooms/transit/review.tsx",
  "app/rooms/transit/scanner.tsx",
  "app/rooms/transit/pass/[token].tsx",

  "app/rooms/work/_layout.tsx",
  "app/rooms/work/index.tsx",
  "app/rooms/work/company/index.tsx",
  "app/rooms/work/company/create.tsx",
  "app/rooms/work/company/join.tsx",
  "app/rooms/work/company/requests.tsx",
  "app/rooms/work/navigation.tsx",
  "app/rooms/work/my/index.tsx",
  "app/rooms/work/department/index.tsx",
  "app/rooms/work/admin/index.tsx",
  "app/rooms/work/profile.tsx",

  "app/rooms/shop/_layout.tsx",
  "app/rooms/shop/index.tsx",

  "app/rooms/bank/_layout.tsx",
  "app/rooms/bank/index.tsx",

  "app/rooms/pay/_layout.tsx",
  "app/rooms/pay/index.tsx",

  "app/rooms/invest/_layout.tsx",
  "app/rooms/invest/index.tsx",

  "app/rooms/stream/_layout.tsx",
  "app/rooms/stream/index.tsx",

  "app/rooms/cinema/_layout.tsx",
  "app/rooms/cinema/index.tsx",

  "app/rooms/drive/_layout.tsx",
  "app/rooms/drive/index.tsx",

  "app/rooms/order/_layout.tsx",
  "app/rooms/order/index.tsx",

  "components/RoomPlaceholder.tsx",
];

function ensureDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

function prettyTitle(file) {
  return file
    .replace(/^app\/rooms\//, "")
    .replace(/^components\//, "")
    .replace(/\/index\.tsx$/, "")
    .replace(/\.tsx$/, "")
    .replace(/\[([^\]]+)\]/g, ":$1")
    .split("/")
    .map((part) =>
      part
        .replace(/[-_]/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase())
    )
    .join(" / ");
}

function layoutContent() {
  return `import React from "react";
import { Stack } from "expo-router";

export default function RoomLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
`;
}

function roomIndexContent(title) {
  return `import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";

export default function Screen() {
  const router = useRouter();

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>${title}</Text>
      <Text style={styles.subtitle}>Room shell recovered successfully.</Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>This room is here</Text>
        <Text style={styles.cardText}>Walls first. Logic later.</Text>
      </View>

      <Pressable style={styles.button} onPress={() => router.back()}>
        <Text style={styles.buttonText}>Go Back</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    minHeight: "100%",
    backgroundColor: "#f3f4f8",
    padding: 20,
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: "#0f172a",
  },
  subtitle: {
    marginTop: 8,
    marginBottom: 18,
    fontSize: 15,
    color: "#6b7280",
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginBottom: 16,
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
  button: {
    backgroundColor: "#081633",
    borderRadius: 14,
    paddingVertical: 14,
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

function roomsIndexContent() {
  return `import React from "react";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { useRouter } from "expo-router";

const rooms = [
  "/rooms/dating",
  "/rooms/chatting",
  "/rooms/berries-stage",
  "/rooms/wallet",
  "/rooms/transit",
  "/rooms/work",
  "/rooms/shop",
  "/rooms/bank",
  "/rooms/pay",
  "/rooms/invest",
  "/rooms/stream",
  "/rooms/cinema",
  "/rooms/drive",
  "/rooms/order",
];

export default function RoomsIndexScreen() {
  const router = useRouter();

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Rooms</Text>
      <Text style={styles.subtitle}>Recovered room map</Text>

      {rooms.map((href) => (
        <Pressable key={href} style={styles.card} onPress={() => router.push(href as any)}>
          <Text style={styles.cardTitle}>{href.replace("/rooms/", "").replace(/-/g, " ")}</Text>
          <Text style={styles.cardText}>{href}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    minHeight: "100%",
    backgroundColor: "#f3f4f8",
    padding: 20,
  },
  title: {
    fontSize: 28,
    fontWeight: "800",
    color: "#0f172a",
  },
  subtitle: {
    marginTop: 8,
    marginBottom: 18,
    fontSize: 15,
    color: "#6b7280",
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginBottom: 12,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0f172a",
    textTransform: "capitalize",
  },
  cardText: {
    marginTop: 6,
    fontSize: 14,
    color: "#6b7280",
  },
});
`;
}

function roomPlaceholderComponent() {
  return `import React from "react";
import { StyleSheet, Text, View } from "react-native";

export default function RoomPlaceholder({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle ?? "Placeholder screen"}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f3f4f8",
    justifyContent: "center",
    alignItems: "center",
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

function screenContent(file) {
  if (file === "app/rooms/index.tsx") return roomsIndexContent();
  if (file === "components/RoomPlaceholder.tsx") return roomPlaceholderComponent();
  if (file.endsWith("/_layout.tsx")) return layoutContent();
  return roomIndexContent(prettyTitle(file));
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

  fs.writeFileSync(fullPath, screenContent(relativeFile), "utf8");
  console.log("created ", relativeFile);
  created += 1;
}

console.log("");
console.log("done");
console.log("created:", created);
console.log("skipped:", skipped);
