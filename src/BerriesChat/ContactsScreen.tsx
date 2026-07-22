import { CameraView, useCameraPermissions } from "expo-camera";
import { router, useFocusEffect } from "expo-router";
import { safeChatBack } from "./ChatNavigation";
import {
  ArrowLeft,
  Check,
  ContactRound,
  MessageCircle,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Smartphone,
  UserPlus,
  Users,
  X,
} from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import QRCode from "react-native-qrcode-svg";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import {
  acceptBerriesContactRequest,
  declineBerriesContactRequest,
  getOrCreateDirectConversation,
  loadBerriesContactRequests,
  loadBerriesContacts,
  loadMyDiscoveryCard,
  makeBerriesContactQrValue,
  matchDeviceContacts,
  resolveBerriesContactQr,
  searchExactBerriesUser,
  sendBerriesContactRequest,
  updateDiscoverySettings,
} from "./ContactDiscoveryEngine";
import type {
  ChatContact,
  ChatContactRequest,
  ChatDiscoveredUser,
  ChatDiscoveryCard,
  DeviceContactMatch,
} from "./ContactDiscoveryTypes";
import { getChatInitials, normalizeChatAvatarUrl } from "./ChatUtils";

type BusyAction = "load" | "search" | "sync" | "request" | "chat" | "settings" | null;

function personName(person: {
  full_name?: string | null;
  username?: string | null;
  local_display_name?: string | null;
}) {
  return (
    person.local_display_name ||
    person.full_name ||
    person.username ||
    "Berries user"
  );
}

function ProfileAvatar({
  person,
  size = 48,
}: {
  person: { full_name?: string | null; username?: string | null; avatar_url?: string | null };
  size?: number;
}) {
  const name = personName(person);
  const avatarUrl = normalizeChatAvatarUrl(person.avatar_url);

  if (avatarUrl) {
    return (
      <Image
        source={{ uri: avatarUrl }}
        style={{ width: size, height: size, borderRadius: size / 2 }}
      />
    );
  }

  return (
    <View
      style={[
        styles.avatarFallback,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
    >
      <Text style={[styles.avatarInitials, { fontSize: Math.max(13, size * 0.32) }]}>
        {getChatInitials(name)}
      </Text>
    </View>
  );
}

export default function ContactsScreen() {
  const [busy, setBusy] = useState<BusyAction>("load");
  const [contacts, setContacts] = useState<ChatContact[]>([]);
  const [requests, setRequests] = useState<ChatContactRequest[]>([]);
  const [deviceMatches, setDeviceMatches] = useState<DeviceContactMatch[]>([]);
  const [deviceContactCount, setDeviceContactCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [contactFilter, setContactFilter] = useState("");
  const [discoveredUser, setDiscoveredUser] = useState<ChatDiscoveredUser | null>(null);
  const [searchedOnce, setSearchedOnce] = useState(false);
  const [card, setCard] = useState<ChatDiscoveryCard | null>(null);
  const [qrVisible, setQrVisible] = useState(false);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [scannerLocked, setScannerLocked] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const mountedRef = useRef(true);

  const incomingRequests = useMemo(
    () => requests.filter((request) => request.direction === "incoming" && request.status === "pending"),
    [requests]
  );
  const outgoingRequests = useMemo(
    () => requests.filter((request) => request.direction === "outgoing" && request.status === "pending"),
    [requests]
  );

  const filteredContacts = useMemo(() => {
    const query = contactFilter.trim().toLowerCase();
    if (!query) return contacts;
    return contacts.filter((contact) =>
      `${contact.full_name || ""} ${contact.username || ""}`.toLowerCase().includes(query)
    );
  }, [contactFilter, contacts]);

  const reload = useCallback(async (showLoader = false) => {
    try {
      if (showLoader) setBusy("load");
      const auth = await supabase.auth.getUser();
      if (!auth.data.user) {
        router.replace("/auth/login" as any);
        return;
      }

      const [contactRows, requestRows, discoveryCard] = await Promise.all([
        loadBerriesContacts(),
        loadBerriesContactRequests(),
        loadMyDiscoveryCard(),
      ]);

      if (!mountedRef.current) return;
      setContacts(contactRows);
      setRequests(requestRows);
      setCard(discoveryCard);
    } catch (error: any) {
      console.log("CONTACTS LOAD ERROR", error);
      Alert.alert("Contacts unavailable", error?.message || "Could not load Berries contacts.");
    } finally {
      if (mountedRef.current) setBusy(null);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reload(true);
    }, [reload])
  );

  useEffect(() => {
    mountedRef.current = true;

    const channel = supabase
      .channel("berries-chat-contact-updates")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_chat_contact_requests" },
        () => void reload(false)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_chat_contacts" },
        () => void reload(false)
      )
      .subscribe();

    return () => {
      mountedRef.current = false;
      void supabase.removeChannel(channel);
    };
  }, [reload]);

  async function runExactSearch() {
    const query = searchQuery.trim();
    if (!query) {
      Alert.alert("Enter full details", "Type the person's complete email address or phone number.");
      return;
    }

    if (!query.includes("@") && query.replace(/\D/g, "").length < 8) {
      Alert.alert("Complete phone number required", "Enter the full phone number, including the country code when possible.");
      return;
    }

    try {
      setBusy("search");
      setSearchedOnce(true);
      const result = await searchExactBerriesUser(query);
      setDiscoveredUser(result);
    } catch (error: any) {
      Alert.alert("Search failed", error?.message || "Could not search for this Berries user.");
    } finally {
      setBusy(null);
    }
  }

  async function syncPhoneContacts() {
    try {
      setBusy("sync");
      const result = await matchDeviceContacts();
      setDeviceMatches(result.matches);
      setDeviceContactCount(result.contactCount);
      if (!result.matches.length) {
        Alert.alert(
          "No registered contacts found",
          "None of the phone contacts Berries was allowed to read currently match a discoverable Berries account."
        );
      }
    } catch (error: any) {
      Alert.alert("Contact sync", error?.message || "Could not check your phone contacts.");
    } finally {
      setBusy(null);
    }
  }

  async function sendRequest(person: ChatDiscoveredUser | DeviceContactMatch) {
    if (!person.user_id) return;
    try {
      setBusy("request");
      await sendBerriesContactRequest(person.user_id);
      const [contactRows, requestRows] = await Promise.all([
        loadBerriesContacts(),
        loadBerriesContactRequests(),
      ]);
      setContacts(contactRows);
      setRequests(requestRows);
      const nextStatus = contactRows.some((item) => item.user_id === person.user_id)
        ? "contact"
        : "outgoing";
      setDiscoveredUser((current) =>
        current?.user_id === person.user_id
          ? { ...current, relationship_status: nextStatus }
          : current
      );
      setDeviceMatches((current) =>
        current.map((item) =>
          item.user_id === person.user_id
            ? { ...item, relationship_status: nextStatus }
            : item
        )
      );
    } catch (error: any) {
      Alert.alert("Contact request failed", error?.message || "Could not send the request.");
    } finally {
      setBusy(null);
    }
  }

  async function acceptRequest(request: ChatContactRequest) {
    try {
      setBusy("request");
      await acceptBerriesContactRequest(request.request_id);
      await reload(false);
    } catch (error: any) {
      Alert.alert("Could not accept", error?.message || "The contact request could not be accepted.");
    } finally {
      setBusy(null);
    }
  }

  async function declineRequest(request: ChatContactRequest) {
    try {
      setBusy("request");
      await declineBerriesContactRequest(request.request_id);
      await reload(false);
    } catch (error: any) {
      Alert.alert("Could not decline", error?.message || "The contact request could not be declined.");
    } finally {
      setBusy(null);
    }
  }

  async function openChat(userId: string) {
    try {
      setBusy("chat");
      const conversationId = await getOrCreateDirectConversation(userId);
      router.replace(`/chat/${conversationId}` as any);
    } catch (error: any) {
      Alert.alert("Chat unavailable", error?.message || "Could not open this conversation.");
    } finally {
      setBusy(null);
    }
  }

  async function shareQr() {
    if (!card?.qr_token) return;
    const value = makeBerriesContactQrValue(card.qr_token);
    await Share.share({
      message: `Add me on Berries: ${value}`,
      url: value,
      title: "My Berries contact QR",
    });
  }

  async function openScanner() {
    setScannerLocked(false);
    setScannerVisible(true);
    if (!cameraPermission?.granted) await requestCameraPermission();
  }

  async function handleQrScanned(data: string) {
    if (scannerLocked) return;
    setScannerLocked(true);

    try {
      const result = await resolveBerriesContactQr(data);
      if (!result) throw new Error("This QR code does not belong to a discoverable Berries account.");
      setDiscoveredUser({ ...result, matched_on: "qr" });
      setSearchQuery("");
      setSearchedOnce(true);
      setScannerVisible(false);
    } catch (error: any) {
      Alert.alert("QR code not recognised", error?.message || "Scan a Berries contact QR code.", [
        { text: "Try again", onPress: () => setScannerLocked(false) },
        { text: "Close", style: "cancel", onPress: () => setScannerVisible(false) },
      ]);
    }
  }

  async function saveSettings(next: ChatDiscoveryCard) {
    try {
      setBusy("settings");
      await updateDiscoverySettings(next);
      setCard(next);
      setSettingsVisible(false);
    } catch (error: any) {
      Alert.alert("Privacy settings", error?.message || "Could not save your discovery settings.");
    } finally {
      setBusy(null);
    }
  }

  if (busy === "load") {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingState}>
          <ActivityIndicator size="large" color="#1d4ed8" />
          <Text style={styles.loadingText}>Opening contacts…</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Pressable accessibilityLabel="Back" onPress={() => safeChatBack("/(tabs)/chat")} style={styles.headerIcon}>
          <ArrowLeft size={24} color="#0f172a" />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.headerTitle}>New chat</Text>
          
        </View>
        <Pressable
          accessibilityLabel="Discovery privacy settings"
          onPress={() => setSettingsVisible(true)}
          style={styles.headerIcon}
        >
          <Settings size={22} color="#1d4ed8" />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.discoveryToolbar}>
          <View style={styles.compactSearchShell}>
            <TextInput
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType={searchQuery.includes("@") ? "email-address" : "default"}
              value={searchQuery}
              onChangeText={(value) => {
                setSearchQuery(value);
                setSearchedOnce(false);
                setDiscoveredUser(null);
              }}
              onSubmitEditing={() => void runExactSearch()}
              placeholder="Email or phone"
              placeholderTextColor="#94a3b8"
              style={styles.compactSearchInput}
            />
            <Pressable accessibilityLabel="Search exact email or phone" onPress={() => void runExactSearch()} style={styles.compactIconButton}>
              {busy === "search" ? <ActivityIndicator color="#1d4ed8" /> : <Search size={21} color="#1d4ed8" />}
            </Pressable>
          </View>
          <Pressable accessibilityLabel="Match phone contacts" onPress={() => void syncPhoneContacts()} style={styles.compactIconButton}>
            {busy === "sync" ? <ActivityIndicator color="#1d4ed8" /> : <Smartphone size={22} color="#1d4ed8" />}
          </Pressable>
          <Pressable accessibilityLabel="Scan a Berries QR code" onPress={() => void openScanner()} style={styles.compactIconButton}>
            <ScanLine size={22} color="#7c3aed" />
          </Pressable>
          <Pressable accessibilityLabel="Show my Berries QR code" onPress={() => setQrVisible(true)} style={styles.compactIconButton}>
            <QrCode size={22} color="#059669" />
          </Pressable>
        </View>

        {discoveredUser ? (
          <DiscoveryResultCard
            person={discoveredUser}
            disabled={busy === "request" || busy === "chat"}
            onAdd={() => void sendRequest(discoveredUser)}
            onChat={() => void openChat(discoveredUser.user_id)}
          />
        ) : searchedOnce && busy !== "search" ? (
          <View style={styles.noResultBox}>
            <ShieldCheck size={20} color="#64748b" />
            <Text style={styles.noResultText}>No discoverable account matched those exact details. Ask the person for their Berries QR code.</Text>
          </View>
        ) : null}

        <Section title={`Contacts (${contacts.length})`} icon={<Users size={19} color="#1d4ed8" />}>
          <View style={styles.contactSearchShell}>
            <Search size={17} color="#64748b" />
            <TextInput value={contactFilter} onChangeText={setContactFilter} placeholder="Search your contacts" placeholderTextColor="#94a3b8" style={styles.contactSearchInput} />
          </View>
          {filteredContacts.length ? (
            <FlatList
              scrollEnabled={false}
              data={filteredContacts}
              keyExtractor={(item) => item.user_id}
              renderItem={({ item }) => (
                <PersonRow
                  person={item}
                  subtitle={item.username ? `@${item.username.replace(/^@/, "")}` : "Berries contact"}
                  onPress={() => void openChat(item.user_id)}
                  right={<MessageCircle size={21} color="#1d4ed8" />}
                />
              )}
              ItemSeparatorComponent={() => <View style={styles.rowSeparator} />}
            />
          ) : (
            <View style={styles.emptyContacts}>
              <Users size={30} color="#94a3b8" />
              <Text style={styles.emptyContactsTitle}>No approved contacts yet</Text>
              <Text style={styles.emptyContactsText}>Use the icons above to match contacts, scan QR, or search exact details.</Text>
            </View>
          )}
        </Section>

        {incomingRequests.length ? (
          <Section title={`Contact requests (${incomingRequests.length})`} icon={<UserPlus size={19} color="#1d4ed8" />}>
            {incomingRequests.map((request) => (
              <RequestRow key={request.request_id} request={request} onAccept={() => void acceptRequest(request)} onDecline={() => void declineRequest(request)} disabled={busy === "request"} />
            ))}
          </Section>
        ) : null}

        {outgoingRequests.length ? (
          <Section title="Requests sent" icon={<RefreshCw size={18} color="#64748b" />}>
            {outgoingRequests.map((request) => (
              <PersonRow key={request.request_id} person={request} subtitle="Waiting for acceptance" right={<Text style={styles.pendingText}>Pending</Text>} />
            ))}
          </Section>
        ) : null}

        {deviceMatches.length ? (
          <Section title={`On Berries from your phone (${deviceMatches.length})`} icon={<ContactRound size={19} color="#059669" />}>
            {deviceMatches.map((match) => (
              <DiscoveryResultCard key={match.user_id} person={match} compact disabled={busy === "request" || busy === "chat"} onAdd={() => void sendRequest(match)} onChat={() => void openChat(match.user_id)} />
            ))}
          </Section>
        ) : null}
      </ScrollView>

      <MyQrModal
        visible={qrVisible}
        card={card}
        onClose={() => setQrVisible(false)}
        onShare={() => void shareQr()}
      />

      <QrScannerModal
        visible={scannerVisible}
        permissionGranted={Boolean(cameraPermission?.granted)}
        canAskAgain={cameraPermission?.canAskAgain !== false}
        locked={scannerLocked}
        onRequestPermission={() => void requestCameraPermission()}
        onScanned={(data) => void handleQrScanned(data)}
        onClose={() => setScannerVisible(false)}
        onRetry={() => setScannerLocked(false)}
      />

      <PrivacyModal
        visible={settingsVisible}
        card={card}
        saving={busy === "settings"}
        onClose={() => setSettingsVisible(false)}
        onSave={(next) => void saveSettings(next)}
      />

      {busy === "chat" || busy === "request" ? (
        <View style={styles.busyToast}>
          <ActivityIndicator color="#ffffff" />
          <Text style={styles.busyToastText}>{busy === "chat" ? "Opening chat…" : "Updating contact…"}</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function Section({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeader}>
        {icon}
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function QuickAction({
  icon,
  title,
  subtitle,
  onPress,
  loading,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onPress: () => void;
  loading?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.quickAction, pressed && styles.pressed]}>
      <View style={styles.quickActionIcon}>{loading ? <ActivityIndicator color="#1d4ed8" /> : icon}</View>
      <Text style={styles.quickActionTitle}>{title}</Text>
      <Text style={styles.quickActionSubtitle}>{subtitle}</Text>
    </Pressable>
  );
}

function PersonRow({
  person,
  subtitle,
  right,
  onPress,
}: {
  person: { full_name?: string | null; username?: string | null; avatar_url?: string | null };
  subtitle?: string;
  right?: React.ReactNode;
  onPress?: () => void;
}) {
  return (
    <Pressable disabled={!onPress} onPress={onPress} style={({ pressed }) => [styles.personRow, pressed && styles.pressed]}>
      <ProfileAvatar person={person} size={46} />
      <View style={styles.personCopy}>
        <Text style={styles.personName} numberOfLines={1}>{personName(person)}</Text>
        {subtitle ? <Text style={styles.personSubtitle} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {right}
    </Pressable>
  );
}

function RequestRow({
  request,
  onAccept,
  onDecline,
  disabled,
}: {
  request: ChatContactRequest;
  onAccept: () => void;
  onDecline: () => void;
  disabled: boolean;
}) {
  return (
    <View style={styles.requestRow}>
      <ProfileAvatar person={request} size={46} />
      <View style={styles.personCopy}>
        <Text style={styles.personName}>{personName(request)}</Text>
        <Text style={styles.personSubtitle}>Wants to connect on Berries</Text>
      </View>
      <Pressable disabled={disabled} onPress={onDecline} style={styles.declineButton}>
        <X size={18} color="#b91c1c" />
      </Pressable>
      <Pressable disabled={disabled} onPress={onAccept} style={styles.acceptButton}>
        <Check size={18} color="#ffffff" />
      </Pressable>
    </View>
  );
}

function DiscoveryResultCard({
  person,
  onAdd,
  onChat,
  disabled,
  compact,
}: {
  person: ChatDiscoveredUser | DeviceContactMatch;
  onAdd: () => void;
  onChat: () => void;
  disabled: boolean;
  compact?: boolean;
}) {
  const relationship = person.relationship_status || "none";
  const localName = "local_display_name" in person ? person.local_display_name : null;
  const subtitle = localName && localName !== person.full_name
    ? `${person.full_name || person.username || "Berries user"} · saved as ${localName}`
    : person.username
      ? `@${String(person.username).replace(/^@/, "")}`
      : person.matched_on === "qr"
        ? "Matched by Berries QR"
        : person.matched_on === "phone"
          ? "Matched from your phone contacts"
          : "Exact Berries account match";

  return (
    <View style={[styles.discoveryResult, compact && styles.discoveryResultCompact]}>
      <ProfileAvatar person={person} size={48} />
      <View style={styles.personCopy}>
        <Text style={styles.personName}>{personName(person)}</Text>
        <Text style={styles.personSubtitle} numberOfLines={2}>{subtitle}</Text>
      </View>
      {relationship === "contact" ? (
        <Pressable disabled={disabled} onPress={onChat} style={styles.chatActionButton}>
          <MessageCircle size={18} color="#ffffff" />
          <Text style={styles.chatActionText}>Chat</Text>
        </Pressable>
      ) : relationship === "outgoing" ? (
        <Text style={styles.pendingText}>Pending</Text>
      ) : (
        <Pressable disabled={disabled} onPress={onAdd} style={styles.addActionButton}>
          <UserPlus size={18} color="#1d4ed8" />
          <Text style={styles.addActionText}>{relationship === "incoming" ? "Accept" : "Add"}</Text>
        </Pressable>
      )}
    </View>
  );
}

function MyQrModal({
  visible,
  card,
  onClose,
  onShare,
}: {
  visible: boolean;
  card: ChatDiscoveryCard | null;
  onClose: () => void;
  onShare: () => void;
}) {
  const value = card?.qr_token ? makeBerriesContactQrValue(card.qr_token) : "";
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.qrSheet}>
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.modalTitle}>My Berries QR</Text>
              <Text style={styles.modalSubtitle}>People can scan this to send you a contact request.</Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeButton}><X size={22} color="#0f172a" /></Pressable>
          </View>
          <View style={styles.qrBox}>
            {value ? <QRCode value={value} size={228} color="#0f172a" backgroundColor="#ffffff" /> : <ActivityIndicator />}
          </View>
          <Text style={styles.qrPrivacyText}>The QR contains a revocable Berries token—not your email or phone number.</Text>
          <Pressable disabled={!value} onPress={onShare} style={styles.primaryWideButton}>
            <Share2 size={19} color="#ffffff" />
            <Text style={styles.primaryWideButtonText}>Share contact link</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function QrScannerModal({
  visible,
  permissionGranted,
  canAskAgain,
  locked,
  onRequestPermission,
  onScanned,
  onClose,
  onRetry,
}: {
  visible: boolean;
  permissionGranted: boolean;
  canAskAgain: boolean;
  locked: boolean;
  onRequestPermission: () => void;
  onScanned: (data: string) => void;
  onClose: () => void;
  onRetry: () => void;
}) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.scannerScreen}>
        <View style={styles.scannerHeader}>
          <Pressable onPress={onClose} style={styles.headerIcon}><X size={25} color="#ffffff" /></Pressable>
          <Text style={styles.scannerTitle}>Scan Berries contact QR</Text>
          <View style={styles.headerIcon} />
        </View>
        {permissionGranted ? (
          <View style={styles.cameraShell}>
            <CameraView
              active={visible}
              facing="back"
              style={StyleSheet.absoluteFill}
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={locked ? undefined : ({ data }) => onScanned(String(data || ""))}
            />
            <View style={styles.scanOverlay}>
              <View style={styles.scanFrame} />
              <Text style={styles.scanInstruction}>Place the Berries QR code inside the frame</Text>
              {locked ? (
                <Pressable onPress={onRetry} style={styles.retryScanButton}>
                  <RefreshCw size={18} color="#ffffff" />
                  <Text style={styles.retryScanText}>Scan again</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : (
          <View style={styles.permissionState}>
            <ScanLine size={54} color="#93c5fd" />
            <Text style={styles.permissionTitle}>Camera access is needed</Text>
            <Text style={styles.permissionText}>
              {canAskAgain
                ? "Allow Berries to use the camera only while you scan contact QR codes."
                : "Camera permission is disabled. Enable it in your phone Settings, then return here."}
            </Text>
            {canAskAgain ? (
              <Pressable onPress={onRequestPermission} style={styles.primaryWideButton}>
                <Text style={styles.primaryWideButtonText}>Allow camera</Text>
              </Pressable>
            ) : null}
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

function PrivacyModal({
  visible,
  card,
  saving,
  onClose,
  onSave,
}: {
  visible: boolean;
  card: ChatDiscoveryCard | null;
  saving: boolean;
  onClose: () => void;
  onSave: (card: ChatDiscoveryCard) => void;
}) {
  const [draft, setDraft] = useState<ChatDiscoveryCard | null>(card);

  useEffect(() => {
    if (visible) setDraft(card);
  }, [card, visible]);

  if (!draft) return null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.privacySheet}>
          <View style={styles.modalHeader}>
            <View style={styles.cardTitleCopy}>
              <Text style={styles.modalTitle}>Contact discovery privacy</Text>
              <Text style={styles.modalSubtitle}>Choose how people who already know you can find you.</Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeButton}><X size={22} color="#0f172a" /></Pressable>
          </View>
          <SettingRow
            title="Exact email search"
            description="Someone must enter your complete account email."
            value={draft.allow_email_search}
            onValueChange={(value) => setDraft({ ...draft, allow_email_search: value })}
          />
          <SettingRow
            title="Exact phone search"
            description="Someone must enter your complete phone number."
            value={draft.allow_phone_search}
            onValueChange={(value) => setDraft({ ...draft, allow_phone_search: value })}
          />
          <SettingRow
            title="Phone contact matching"
            description="Allows privacy-preserving hash matching from address books."
            value={draft.allow_contact_matching}
            onValueChange={(value) => setDraft({ ...draft, allow_contact_matching: value })}
          />
          <SettingRow
            title="QR contact requests"
            description="Allows your personal Berries QR token to be resolved."
            value={draft.allow_qr_invites}
            onValueChange={(value) => setDraft({ ...draft, allow_qr_invites: value })}
          />
          <Pressable disabled={saving} onPress={() => onSave(draft)} style={styles.primaryWideButton}>
            {saving ? <ActivityIndicator color="#ffffff" /> : <ShieldCheck size={19} color="#ffffff" />}
            <Text style={styles.primaryWideButtonText}>Save privacy settings</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function SettingRow({
  title,
  description,
  value,
  onValueChange,
}: {
  title: string;
  description: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.settingRow}>
      <View style={styles.settingCopy}>
        <Text style={styles.settingTitle}>{title}</Text>
        <Text style={styles.settingDescription}>{description}</Text>
      </View>
      <Switch value={value} onValueChange={onValueChange} trackColor={{ false: "#cbd5e1", true: "#93c5fd" }} thumbColor={value ? "#1d4ed8" : "#ffffff"} />
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f5f8ff" },
  loadingState: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  loadingText: { color: "#64748b", fontSize: 14, fontWeight: "800" },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 10, backgroundColor: "#ffffff", borderBottomWidth: 1, borderBottomColor: "#e2e8f0" },
  headerIcon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  headerCopy: { flex: 1 },
  headerTitle: { color: "#0f172a", fontSize: 22, fontWeight: "900" },
  headerSubtitle: { color: "#64748b", fontSize: 11, fontWeight: "700", marginTop: 2 },
  scrollContent: { padding: 14, paddingBottom: 48, gap: 12 },
  discoveryToolbar: { flexDirection: "row", alignItems: "center", gap: 8 },
  compactSearchShell: { flex: 1, minHeight: 48, flexDirection: "row", alignItems: "center", borderRadius: 16, borderWidth: 1, borderColor: "#dbeafe", backgroundColor: "#ffffff", paddingLeft: 13 },
  compactSearchInput: { flex: 1, minWidth: 0, color: "#0f172a", fontSize: 14, fontWeight: "700" },
  compactIconButton: { width: 48, height: 48, borderRadius: 16, borderWidth: 1, borderColor: "#dbeafe", backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center" },
  exactSearchCard: { backgroundColor: "#ffffff", borderRadius: 22, borderWidth: 1, borderColor: "#dbeafe", padding: 16, shadowColor: "#1e3a8a", shadowOpacity: 0.05, shadowRadius: 14, shadowOffset: { width: 0, height: 5 } },
  cardTitleRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  cardTitleCopy: { flex: 1 },
  cardTitle: { color: "#0f172a", fontSize: 17, fontWeight: "900" },
  cardHint: { color: "#64748b", fontSize: 12, fontWeight: "600", lineHeight: 18, marginTop: 3 },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14 },
  exactInput: { flex: 1, minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: "#cbd5e1", backgroundColor: "#f8fafc", paddingHorizontal: 14, color: "#0f172a", fontSize: 14, fontWeight: "700" },
  searchButton: { width: 48, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#1d4ed8" },
  noResultBox: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 14, backgroundColor: "#f8fafc", borderRadius: 14, padding: 12 },
  noResultText: { flex: 1, color: "#64748b", fontSize: 12, fontWeight: "600", lineHeight: 18 },
  quickActions: { flexDirection: "row", gap: 10 },
  quickAction: { flex: 1, minHeight: 126, backgroundColor: "#ffffff", borderRadius: 20, borderWidth: 1, borderColor: "#e2e8f0", padding: 12, alignItems: "center", justifyContent: "center" },
  quickActionIcon: { width: 46, height: 46, borderRadius: 16, backgroundColor: "#eff6ff", alignItems: "center", justifyContent: "center", marginBottom: 8 },
  quickActionTitle: { color: "#0f172a", fontSize: 13, fontWeight: "900", textAlign: "center" },
  quickActionSubtitle: { color: "#64748b", fontSize: 10, lineHeight: 14, fontWeight: "600", textAlign: "center", marginTop: 3 },
  pressed: { opacity: 0.72 },
  sectionCard: { backgroundColor: "#ffffff", borderRadius: 22, borderWidth: 1, borderColor: "#e2e8f0", padding: 14 },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  sectionTitle: { color: "#0f172a", fontSize: 16, fontWeight: "900" },
  sectionDescription: { color: "#64748b", fontSize: 11, lineHeight: 17, fontWeight: "600", marginBottom: 8 },
  personRow: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 7 },
  personCopy: { flex: 1, minWidth: 0 },
  personName: { color: "#0f172a", fontSize: 14, fontWeight: "900" },
  personSubtitle: { color: "#64748b", fontSize: 11, fontWeight: "600", lineHeight: 16, marginTop: 3 },
  avatarFallback: { backgroundColor: "#dbeafe", alignItems: "center", justifyContent: "center" },
  avatarInitials: { color: "#1d4ed8", fontWeight: "900" },
  rowSeparator: { height: 1, backgroundColor: "#eef2f7", marginLeft: 58 },
  requestRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  acceptButton: { width: 38, height: 38, borderRadius: 13, backgroundColor: "#1d4ed8", alignItems: "center", justifyContent: "center" },
  declineButton: { width: 38, height: 38, borderRadius: 13, backgroundColor: "#fee2e2", alignItems: "center", justifyContent: "center" },
  pendingText: { color: "#b45309", fontSize: 11, fontWeight: "900", backgroundColor: "#fef3c7", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 6 },
  discoveryResult: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12, padding: 11, borderRadius: 16, backgroundColor: "#f8fafc", borderWidth: 1, borderColor: "#e2e8f0" },
  discoveryResultCompact: { marginTop: 5 },
  addActionButton: { flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 9, backgroundColor: "#dbeafe" },
  addActionText: { color: "#1d4ed8", fontSize: 12, fontWeight: "900" },
  chatActionButton: { flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 9, backgroundColor: "#1d4ed8" },
  chatActionText: { color: "#ffffff", fontSize: 12, fontWeight: "900" },
  contactSearchShell: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#f1f5f9", borderRadius: 13, paddingHorizontal: 12, marginBottom: 5 },
  contactSearchInput: { flex: 1, minHeight: 42, color: "#0f172a", fontSize: 13, fontWeight: "700" },
  emptyContacts: { alignItems: "center", paddingVertical: 24, paddingHorizontal: 18 },
  emptyContactsTitle: { color: "#334155", fontSize: 15, fontWeight: "900", marginTop: 8 },
  emptyContactsText: { color: "#64748b", fontSize: 11, lineHeight: 17, textAlign: "center", fontWeight: "600", marginTop: 5 },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.48)", justifyContent: "flex-end" },
  qrSheet: { backgroundColor: "#ffffff", borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 32 },
  privacySheet: { backgroundColor: "#ffffff", borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 32 },
  modalHeader: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  modalTitle: { color: "#0f172a", fontSize: 20, fontWeight: "900" },
  modalSubtitle: { color: "#64748b", fontSize: 11, fontWeight: "600", lineHeight: 17, marginTop: 3 },
  closeButton: { width: 40, height: 40, borderRadius: 14, backgroundColor: "#f1f5f9", alignItems: "center", justifyContent: "center" },
  qrBox: { alignSelf: "center", marginVertical: 24, borderRadius: 24, borderWidth: 1, borderColor: "#dbeafe", padding: 16, backgroundColor: "#ffffff" },
  qrPrivacyText: { color: "#64748b", fontSize: 11, lineHeight: 17, textAlign: "center", fontWeight: "600", marginBottom: 16 },
  primaryWideButton: { minHeight: 50, borderRadius: 15, backgroundColor: "#1d4ed8", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 18 },
  primaryWideButtonText: { color: "#ffffff", fontSize: 14, fontWeight: "900" },
  scannerScreen: { flex: 1, backgroundColor: "#020617" },
  scannerHeader: { height: 64, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10 },
  scannerTitle: { color: "#ffffff", fontSize: 17, fontWeight: "900" },
  cameraShell: { flex: 1, overflow: "hidden" },
  scanOverlay: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(2,6,23,0.22)" },
  scanFrame: { width: 270, height: 270, borderRadius: 28, borderWidth: 4, borderColor: "#60a5fa", backgroundColor: "transparent" },
  scanInstruction: { color: "#ffffff", fontSize: 13, fontWeight: "800", marginTop: 20, backgroundColor: "rgba(15,23,42,0.72)", paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
  retryScanButton: { marginTop: 12, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, backgroundColor: "#1d4ed8" },
  retryScanText: { color: "#ffffff", fontSize: 12, fontWeight: "900" },
  permissionState: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 30 },
  permissionTitle: { color: "#ffffff", fontSize: 21, fontWeight: "900", marginTop: 16 },
  permissionText: { color: "#cbd5e1", fontSize: 13, lineHeight: 20, textAlign: "center", fontWeight: "600", marginTop: 8, marginBottom: 20 },
  settingRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: "#eef2f7" },
  settingCopy: { flex: 1 },
  settingTitle: { color: "#0f172a", fontSize: 14, fontWeight: "900" },
  settingDescription: { color: "#64748b", fontSize: 11, lineHeight: 16, fontWeight: "600", marginTop: 3 },
  busyToast: { position: "absolute", left: 24, right: 24, bottom: 28, minHeight: 54, borderRadius: 18, backgroundColor: "rgba(15,23,42,0.92)", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  busyToastText: { color: "#ffffff", fontSize: 13, fontWeight: "900" },
});
