import { Stack } from "expo-router";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { registerGlobals, setupIOSAudioManagement } from "@livekit/react-native";
import ChatCallProvider from "../src/BerriesChat/ChatCallProvider";
import { getChatCallAppleAudioConfiguration } from "../src/BerriesChat/ChatCallAudioRoute";

// Expo Go does not contain LiveKit's native WebRTC module. Register the
// LiveKit globals only inside a native development or production build.
if (Constants.executionEnvironment !== ExecutionEnvironment.StoreClient) {
  registerGlobals({ autoConfigureAudioSession: false });
  setupIOSAudioManagement(false, getChatCallAppleAudioConfiguration);
}

export default function RootLayout() {
  // Supabase's client is the only owner of Realtime/Phoenix sockets. Opening
  // the raw endpoint here produced malformed frames without a `topic` key.
  return (
    <ChatCallProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </ChatCallProvider>
  );
}
