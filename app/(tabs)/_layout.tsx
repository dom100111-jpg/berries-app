import { Tabs } from "expo-router";
import { Home, MessageCircle, Plus, Settings, User } from "lucide-react-native";
import React from "react";

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarActiveTintColor: "#111827",
        tabBarInactiveTintColor: "#94a3b8",
        tabBarStyle: {
          height: 62,
          paddingTop: 7,
          borderTopColor: "#e5e7eb",
          backgroundColor: "#ffffff",
        },
      }}
    >
      <Tabs.Screen name="home" options={{ tabBarIcon: ({ color }) => <Home color={color} size={21} /> }} />
      <Tabs.Screen name="chat" options={{ tabBarIcon: ({ color }) => <MessageCircle color={color} size={21} /> }} />
      <Tabs.Screen name="create" options={{ tabBarIcon: ({ color }) => <Plus color={color} size={25} strokeWidth={2.4} /> }} />
      <Tabs.Screen name="settings" options={{ tabBarIcon: ({ color }) => <Settings color={color} size={21} /> }} />
      <Tabs.Screen name="profile" options={{ tabBarIcon: ({ color }) => <User color={color} size={21} /> }} />

      <Tabs.Screen name="explore" options={{ href: null }} />
      <Tabs.Screen name="mall" options={{ href: null }} />
      <Tabs.Screen name="discover" options={{ href: null }} />
    </Tabs>
  );
}
