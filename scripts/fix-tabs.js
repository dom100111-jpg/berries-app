const fs = require("fs");
const path = require("path");

const tabsDir = path.join(process.cwd(), "app/(tabs)");

const correctTabs = ["public", "mall", "feed", "discover", "me"];

function ensureFile(name) {
  const filePath = path.join(tabsDir, `${name}.tsx`);
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(
      filePath,
`import React from "react";
import { View, Text } from "react-native";

export default function Screen() {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Text>${name.toUpperCase()} SCREEN</Text>
    </View>
  );
}
`
    );
    console.log("created", filePath);
  } else {
    console.log("exists", filePath);
  }
}

// ensure tabs folder
if (!fs.existsSync(tabsDir)) {
  fs.mkdirSync(tabsDir, { recursive: true });
}

// create correct tab files
correctTabs.forEach(ensureFile);

// create clean layout
const layoutPath = path.join(tabsDir, "_layout.tsx");

fs.writeFileSync(
  layoutPath,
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
    </Tabs>
  );
}
`
);

console.log("tabs layout fixed");
