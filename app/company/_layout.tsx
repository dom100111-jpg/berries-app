import { Tabs } from "expo-router";
import React from "react";
import {
  KeyboardAvoidingView,
  Platform,
  TouchableWithoutFeedback,
  Keyboard,
  View,
} from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import {
  Building2,
  User,
  MessageCircle,
  Settings,
  BriefcaseBusiness,
} from "lucide-react-native";

export default function CompanyLayout() {
  return (
    <SafeAreaProvider>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <KeyboardAvoidingView
          style={{ flex: 1, backgroundColor: "transparent" }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={0}
        >
          <View
            style={{
              flex: 1,
              backgroundColor: "rgba(243,244,246,0.82)",
            }}
          >
            <Tabs
              screenOptions={{
                headerShown: false,
                sceneStyle: {
                  backgroundColor: "transparent",
                },
                tabBarActiveTintColor: "#081534",
                tabBarInactiveTintColor: "#94a3b8",
                tabBarStyle: {
                  height: 70,
                  paddingTop: 8,
                  paddingBottom: 10,
                  backgroundColor: "rgba(255,255,255,0.78)",
                  borderTopWidth: 1,
                  borderTopColor: "rgba(203,213,225,0.7)",
                  position: "absolute",
                  left: 12,
                  right: 12,
                  bottom: 12,
                  borderRadius: 22,
                  elevation: 0,
                  shadowColor: "#000",
                  shadowOpacity: 0.08,
                  shadowRadius: 12,
                  shadowOffset: { width: 0, height: 4 },
                },
                tabBarLabelStyle: {
                  fontSize: 11,
                  fontWeight: "700",
                  marginTop: 2,
                },
                tabBarItemStyle: {
                  borderRadius: 16,
                  marginHorizontal: 2,
                },
              }}
            >
              <Tabs.Screen
                name="company"
                options={{
                  title: "Company",
                  tabBarIcon: ({ color, size }) => (
                    <Building2 color={color} size={size} />
                  ),
                }}
              />

              <Tabs.Screen
                name="me"
                options={{
                  title: "Me",
                  tabBarIcon: ({ color, size }) => (
                    <User color={color} size={size} />
                  ),
                }}
              />

              <Tabs.Screen
                name="my-manager"
                options={{
                  title: "Manager",
                  tabBarIcon: ({ color, size }) => (
                    <BriefcaseBusiness color={color} size={size} />
                  ),
                }}
              />

              <Tabs.Screen
                name="communication"
                options={{
                  title: "Chat",
                  tabBarIcon: ({ color, size }) => (
                    <MessageCircle color={color} size={size} />
                  ),
                }}
              />

              <Tabs.Screen
                name="settings"
                options={{
                  title: "Settings",
                  tabBarIcon: ({ color, size }) => (
                    <Settings color={color} size={size} />
                  ),
                }}
              />

              <Tabs.Screen
                name="clients"
                options={{
                  href: null,
                }}
              />

              <Tabs.Screen
                name="products"
                options={{
                  href: null,
                }}
              />
            </Tabs>
          </View>
        </KeyboardAvoidingView>
      </TouchableWithoutFeedback>
    </SafeAreaProvider>
  );
}