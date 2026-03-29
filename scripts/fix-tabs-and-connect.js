const fs = require("fs");
const path = require("path");

const root = process.cwd();

const files = [
  "app/(tabs)/public.tsx",
  "app/(tabs)/mall.tsx",
  "app/(tabs)/feed.tsx",
  "app/(tabs)/discover.tsx",
  "app/(tabs)/me.tsx",
  "app/contacts.tsx",
  "app/chat/[conversationId].tsx",
  "app/create-profile.tsx",
];

function ensureDir(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}

function placeholder(title, subtitle = "Placeholder screen") {
  return `import React from "react";
import { StyleSheet, Text, View } from "react-native";

export default function Screen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>${title}</Text>
      <Text style={styles.subtitle}>${subtitle}</Text>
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
  if (file === "app/contacts.tsx") {
    return placeholder("Contacts", "Recovered contacts placeholder");
  }
  if (file === "app/chat/[conversationId].tsx") {
    return `import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";

export default function ChatScreen() {
  const { conversationId } = useLocalSearchParams();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Chat</Text>
      <Text style={styles.subtitle}>Conversation: {String(conversationId ?? "")}</Text>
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
  },
  subtitle: {
    marginTop: 10,
    fontSize: 15,
    color: "#6b7280",
  },
});
`;
  }
  if (file === "app/create-profile.tsx") {
    return placeholder("Create Profile", "Recovered profile editor placeholder");
  }
  return "";
}

let created = 0;
let skipped = 0;

// create placeholders only if missing
for (const relativeFile of files) {
  const fullPath = path.join(root, relativeFile);
  ensureDir(fullPath);

  if (fs.existsSync(fullPath)) {
    console.log("skipped ", relativeFile);
    skipped += 1;
    continue;
  }

  const body = content(relativeFile);
  if (body) {
    fs.writeFileSync(fullPath, body, "utf8");
    console.log("created ", relativeFile);
    created += 1;
  }
}

// always overwrite tabs layout to sort tabs correctly
const tabsLayoutPath = path.join(root, "app/(tabs)/_layout.tsx");
ensureDir(tabsLayoutPath);
fs.writeFileSync(
  tabsLayoutPath,
`import React from "react";
import { Tabs } from "expo-router";

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="public" options={{ title: "Public" }} />
      <Tabs.Screen name="mall" options={{ title: "Mall" }} />
      <Tabs.Screen name="feed" options={{ title: "Feed" }} />
      <Tabs.Screen name="discover" options={{ title: "Discover" }} />
      <Tabs.Screen name="me" options={{ title: "Me" }} />
      <Tabs.Screen name="profile" options={{ href: null }} />
      <Tabs.Screen name="chats" options={{ href: null }} />
    </Tabs>
  );
}
`,
  "utf8"
);
console.log("updated  app/(tabs)/_layout.tsx");

console.log("");
console.log("done");
console.log("created:", created);
console.log("skipped:", skipped);
