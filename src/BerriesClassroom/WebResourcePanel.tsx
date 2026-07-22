import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, Dimensions, PanResponder, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { WebView } from "react-native-webview";
import type { ClassroomResourceLayer } from "./ClassroomResourceEngine";
import { WebSearchProvider } from "./WebSearchProvider";

type Props = {
  layer: ClassroomResourceLayer;
  editable: boolean;
  onChange: (patch: Partial<ClassroomResourceLayer>) => void;
  onClose: () => void;
};

export function WebResourcePanel({ layer, editable, onChange, onClose }: Props) {
  const provider = useMemo(() => new WebSearchProvider(), []);
  const webRef = useRef<WebView>(null);
  const position = useRef(new Animated.ValueXY({ x: layer.x, y: layer.y })).current;
  const [address, setAddress] = useState(layer.target.url);
  const [currentUrl, setCurrentUrl] = useState(layer.target.url);
  const [loading, setLoading] = useState(false);
  const [canBack, setCanBack] = useState(false);
  const [canForward, setCanForward] = useState(false);
  const isGame = layer.target.kind === "game";
  const startSize = useRef({ width: layer.width, height: layer.height });

  React.useEffect(() => {
    position.setValue({ x: layer.x, y: layer.y });
    setAddress(layer.target.url);
    setCurrentUrl(layer.target.url);
  }, [layer.id, layer.revision]);

  const drag = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => editable,
    onPanResponderGrant: () => position.setOffset({ x: (position.x as any)._value, y: (position.y as any)._value }),
    onPanResponderMove: Animated.event([null, { dx: position.x, dy: position.y }], { useNativeDriver: false }),
    onPanResponderRelease: () => {
      position.flattenOffset();
      onChange({ x: (position.x as any)._value, y: (position.y as any)._value, active: true });
    },
  })).current;
  const resize = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => editable,
    onPanResponderGrant: () => { startSize.current = { width: layer.width, height: layer.height }; },
    onPanResponderMove: (_, gesture) => onChange({
      width: Math.max(300, Math.min(Dimensions.get("window").width - 20, startSize.current.width + gesture.dx)),
      height: Math.max(300, Math.min(Dimensions.get("window").height - 100, startSize.current.height + gesture.dy)),
      active: true,
    }),
  })).current;

  if (layer.minimized) return null;
  const navigate = () => {
    if (!editable) return;
    const normalized = provider.normalizeAddress(address);
    if (normalized) {
      const target = { ...layer.target, url: normalized };
      setCurrentUrl(normalized); setAddress(normalized); onChange({ target, active: true });
    }
  };

  return <Animated.View style={[styles.panel, { width: layer.width, height: layer.height, transform: position.getTranslateTransform(), zIndex: layer.active ? 110 : 90 }]}>
    <Pressable onPress={() => editable && onChange({ active: true })} style={styles.fill}>
      <View style={styles.header} {...drag.panHandlers}>
        <View style={styles.titleRow}><MaterialCommunityIcons name={layer.target.icon as any} size={18} color={layer.target.color || "#0f67ff"} /><View><Text style={styles.title}>{isGame ? layer.target.title : layer.target.query}</Text><Text style={styles.subtitle}>{isGame ? (layer.interactionLocked ? "Classroom game · interaction locked" : "Classroom game · students may interact") : editable ? "Shared live resource · teacher controlled" : "Following teacher resource"}</Text></View></View>
        <View style={styles.headerActions}>
          {editable && isGame && <Pressable accessibilityLabel={layer.interactionLocked ? "Unlock game interaction" : "Lock game interaction"} onPress={() => onChange({ interactionLocked: !layer.interactionLocked, active: true })} style={[styles.iconButton, !layer.interactionLocked && styles.unlockedButton]}><MaterialCommunityIcons name={layer.interactionLocked ? "lock-outline" : "lock-open-variant-outline"} size={18} color={layer.interactionLocked ? "#475569" : "#166534"} /></Pressable>}
          {editable && isGame && <Pressable accessibilityLabel="Reset game" onPress={() => onChange({ sessionKey: layer.sessionKey + 1, active: true })} style={styles.iconButton}><MaterialCommunityIcons name="restart" size={19} color="#475569" /></Pressable>}
          {editable && <Pressable onPress={() => onChange({ minimized: true })} style={styles.iconButton}><MaterialCommunityIcons name="minus" size={19} color="#475569" /></Pressable>}
          {editable && <Pressable onPress={onClose} style={styles.iconButton}><MaterialCommunityIcons name="close" size={19} color="#475569" /></Pressable>}
        </View>
      </View>
      <View style={styles.toolbar}>
        <Pressable disabled={!canBack} onPress={() => webRef.current?.goBack()} style={[styles.iconButton, !canBack && styles.disabled]}><MaterialCommunityIcons name="arrow-left" size={18} color="#334155" /></Pressable>
        <Pressable disabled={!canForward} onPress={() => webRef.current?.goForward()} style={[styles.iconButton, !canForward && styles.disabled]}><MaterialCommunityIcons name="arrow-right" size={18} color="#334155" /></Pressable>
        <Pressable onPress={() => webRef.current?.reload()} style={styles.iconButton}><MaterialCommunityIcons name="reload" size={18} color="#334155" /></Pressable>
        <View style={styles.addressBox}><MaterialCommunityIcons name="lock-outline" size={14} color="#16a34a" /><TextInput editable={editable} value={address} onChangeText={setAddress} onSubmitEditing={navigate} autoCapitalize="none" autoCorrect={false} returnKeyType="go" style={styles.address} /></View>
        {editable && <Pressable onPress={navigate} style={styles.go}><Text style={styles.goText}>Go</Text></Pressable>}
      </View>
      <View style={styles.webFrame}>
        {loading && <View style={styles.loading}><ActivityIndicator color="#0f67ff" /><Text style={styles.loadingText}>Loading resource…</Text></View>}
        <WebView key={`${layer.id}:${layer.sessionKey}`} ref={webRef} source={{ uri: currentUrl }} onLoadStart={() => setLoading(true)} onLoadEnd={() => setLoading(false)} onNavigationStateChange={(nav) => { setCanBack(nav.canGoBack); setCanForward(nav.canGoForward); setAddress(nav.url); if (editable && nav.url !== layer.target.url) onChange({ target: { ...layer.target, url: nav.url } }); }} javaScriptEnabled domStorageEnabled allowsInlineMediaPlayback setSupportMultipleWindows={false} />
        {isGame && layer.interactionLocked && <View style={styles.interactionShield}><MaterialCommunityIcons name="lock-outline" size={24} color="#475569" /><Text style={styles.shieldTitle}>Game controls locked</Text><Text style={styles.shieldText}>{editable ? "Unlock from the game header when students may interact." : "The teacher controls when interaction begins."}</Text></View>}
      </View>
      {editable && <View style={styles.resizeHandle} {...resize.panHandlers}><MaterialCommunityIcons name="resize-bottom-right" size={18} color="#64748b" /></View>}
    </Pressable>
  </Animated.View>;
}

const styles = StyleSheet.create({
  panel: { position: "absolute", top: 0, left: 0, overflow: "hidden", borderRadius: 18, backgroundColor: "#fff", borderWidth: 1, borderColor: "#93c5fd", shadowColor: "#0f172a", shadowOpacity: 0.24, shadowRadius: 22, shadowOffset: { width: 0, height: 10 }, elevation: 20 }, fill: { flex: 1 },
  header: { minHeight: 52, paddingHorizontal: 11, flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#f8fbff", borderBottomWidth: 1, borderBottomColor: "#dbeafe" }, headerActions: { flexDirection: "row", gap: 5 }, titleRow: { flexDirection: "row", alignItems: "center", gap: 8 }, title: { maxWidth: 420, color: "#111827", fontSize: 12, fontWeight: "900" }, subtitle: { marginTop: 1, color: "#64748b", fontSize: 8, fontWeight: "700" },
  toolbar: { minHeight: 46, paddingHorizontal: 7, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#e2e8f0" }, iconButton: { width: 32, height: 32, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: "#f1f5f9" }, disabled: { opacity: 0.35 }, addressBox: { flex: 1, minHeight: 34, paddingHorizontal: 8, borderRadius: 9, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#f8fafc", borderWidth: 1, borderColor: "#cbd5e1" }, address: { flex: 1, color: "#334155", fontSize: 9 }, go: { height: 32, paddingHorizontal: 12, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: "#0f67ff" }, goText: { color: "#fff", fontSize: 9, fontWeight: "900" },
  webFrame: { flex: 1, backgroundColor: "#fff" }, unlockedButton: { backgroundColor: "#dcfce7" }, interactionShield: { position: "absolute", zIndex: 4, left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center", padding: 24, backgroundColor: "#f8fafce8" }, shieldTitle: { marginTop: 7, color: "#334155", fontSize: 12, fontWeight: "900" }, shieldText: { marginTop: 4, maxWidth: 280, color: "#64748b", fontSize: 9, lineHeight: 14, textAlign: "center", fontWeight: "700" }, loading: { position: "absolute", zIndex: 2, top: 10, alignSelf: "center", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 13, flexDirection: "row", alignItems: "center", gap: 7, backgroundColor: "#ffffffee", borderWidth: 1, borderColor: "#dbeafe" }, loadingText: { color: "#334155", fontSize: 8, fontWeight: "800" }, resizeHandle: { position: "absolute", right: 0, bottom: 0, width: 34, height: 34, alignItems: "center", justifyContent: "center", backgroundColor: "#ffffffdd", borderTopLeftRadius: 12 },
});
