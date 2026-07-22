import { router } from "expo-router";

export function safeChatBack(fallback = "/(tabs)/chat") {
  try {
    if (typeof router.canGoBack === "function" && router.canGoBack()) {
      router.back();
      return;
    }
  } catch {}
  router.replace(fallback as any);
}

export function openChatCreateMenu() {
  router.push("/chat/create-post" as any);
}
