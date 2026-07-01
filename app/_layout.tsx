import { Stack } from "expo-router";
import { useEffect } from "react";
import { getSocketService } from "../src/services/SocketService";

// 🔴 Your Supabase Realtime WebSocket URL
const SOCKET_URL = "wss://izypoumijotguixznldf.supabase.co/realtime/v1/websocket";

export default function RootLayout() {
  useEffect(() => {
    // Initialize the socket when the app starts
    const socket = getSocketService(SOCKET_URL, {
      autoConnect: true,
      reconnectAttempts: 10,
      heartbeatInterval: 15000,
    });

    // Optional: Listen for connection events for debugging
    socket.on((event) => {
      if (event.type === "connect") {
        console.log("✅ Socket connected to Supabase Realtime!");
      }
      if (event.type === "disconnect") {
        console.log("❌ Socket disconnected:", event.reason);
      }
      if (event.type === "reconnecting") {
        console.log(`🔄 Reconnecting (attempt ${event.attempt})`);
      }
      if (event.type === "error") {
        console.error("🚨 Socket error:", event.error);
      }
    });

    // Cleanup on unmount
    return () => {
      socket.disconnect();
    };
  }, []);

  return <Stack screenOptions={{ headerShown: false }} />;
}