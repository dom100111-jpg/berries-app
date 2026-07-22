import * as Contacts from "expo-contacts";
import * as Crypto from "expo-crypto";
import { supabase } from "../lib/supabase";
import type {
  ChatContact,
  ChatContactRequest,
  ChatDiscoveredUser,
  ChatDiscoveryCard,
  DeviceContactHash,
  DeviceContactMatch,
} from "./ContactDiscoveryTypes";

const HASH_CHUNK_SIZE = 350;

function unique(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

function chunk<T>(values: T[], size: number) {
  const chunks: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    chunks.push(values.slice(index, index + size));
  }
  return chunks;
}

export function normalizeDiscoveryEmail(value?: string | null) {
  return String(value || "").trim().toLowerCase();
}

export function normalizeDiscoveryPhone(value?: string | null) {
  return String(value || "").replace(/\D/g, "");
}

export function getPhoneDiscoveryVariants(value?: string | null) {
  const digits = normalizeDiscoveryPhone(value);
  if (!digits) return [];

  const variants = [digits];
  if (digits.length >= 10) variants.push(digits.slice(-10));
  if (digits.length >= 9) variants.push(digits.slice(-9));

  return unique(variants);
}

async function sha256(value: string) {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value, {
    encoding: Crypto.CryptoEncoding.HEX,
  });
}

export async function refreshMyDiscoveryIdentity() {
  const { error } = await supabase.rpc("berries_chat_refresh_discovery_identity");
  if (error) throw error;
}

export async function loadMyDiscoveryCard(): Promise<ChatDiscoveryCard> {
  await refreshMyDiscoveryIdentity();

  const { data, error } = await supabase.rpc("berries_chat_get_my_discovery_card");
  if (error) throw error;

  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.qr_token) throw new Error("Your Berries contact QR could not be created.");

  return row as ChatDiscoveryCard;
}

export async function updateDiscoverySettings(settings: {
  allow_email_search: boolean;
  allow_phone_search: boolean;
  allow_contact_matching: boolean;
  allow_qr_invites: boolean;
}) {
  const { error } = await supabase.rpc("berries_chat_update_discovery_settings", {
    p_allow_email_search: settings.allow_email_search,
    p_allow_phone_search: settings.allow_phone_search,
    p_allow_contact_matching: settings.allow_contact_matching,
    p_allow_qr_invites: settings.allow_qr_invites,
  });

  if (error) throw error;
}

export async function searchExactBerriesUser(query: string): Promise<ChatDiscoveredUser | null> {
  const safeQuery = String(query || "").trim();
  if (!safeQuery) return null;

  const { data, error } = await supabase.rpc("berries_chat_search_exact", {
    p_query: safeQuery,
  });
  if (error) throw error;

  const rows = (data || []) as ChatDiscoveredUser[];
  return rows[0] || null;
}

export async function resolveBerriesContactQr(value: string): Promise<ChatDiscoveredUser | null> {
  const token = parseBerriesContactQrToken(value);
  if (!token) throw new Error("This is not a valid Berries contact QR code.");

  const { data, error } = await supabase.rpc("berries_chat_resolve_qr", {
    p_token: token,
  });
  if (error) throw error;

  const rows = (data || []) as ChatDiscoveredUser[];
  return rows[0] || null;
}

export async function loadBerriesContacts(): Promise<ChatContact[]> {
  const { data, error } = await supabase.rpc("berries_chat_list_contacts");
  if (error) throw error;
  return (data || []) as ChatContact[];
}

export async function loadBerriesContactRequests(): Promise<ChatContactRequest[]> {
  const { data, error } = await supabase.rpc("berries_chat_list_contact_requests");
  if (error) throw error;
  return (data || []) as ChatContactRequest[];
}

export async function sendBerriesContactRequest(targetUserId: string) {
  const { data, error } = await supabase.rpc("berries_chat_send_contact_request", {
    p_target_user_id: targetUserId,
  });
  if (error) throw error;
  return data as string | null;
}

export async function acceptBerriesContactRequest(requestId: string) {
  const { error } = await supabase.rpc("berries_chat_accept_contact_request", {
    p_request_id: requestId,
  });
  if (error) throw error;
}

export async function declineBerriesContactRequest(requestId: string) {
  const { error } = await supabase.rpc("berries_chat_decline_contact_request", {
    p_request_id: requestId,
  });
  if (error) throw error;
}

export async function getOrCreateDirectConversation(otherUserId: string) {
  const { data, error } = await supabase.rpc(
    "berries_chat_get_or_create_direct_conversation",
    { p_other_user_id: otherUserId }
  );
  if (error) throw error;

  const conversationId = String(data || "").trim();
  if (!conversationId) throw new Error("The conversation could not be opened.");
  return conversationId;
}

export function makeBerriesContactQrValue(qrToken: string) {
  return `berries://chat-contact?token=${encodeURIComponent(qrToken)}`;
}

export function parseBerriesContactQrToken(value?: string | null) {
  const safe = String(value || "").trim();
  if (!safe) return "";

  const uuidMatch = safe.match(
    /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i
  );
  if (!uuidMatch) return "";
  return uuidMatch[0].toLowerCase();
}

async function createDeviceContactHashes() {
  const available = await Contacts.isAvailableAsync();
  if (!available) {
    throw new Error("Phone contacts are not available on this device.");
  }

  const permission = await Contacts.requestPermissionsAsync();
  if (!permission.granted) {
    const denied = new Error(
      permission.canAskAgain
        ? "Berries needs contact permission to show which people already use the app."
        : "Contact permission is disabled. Open your phone Settings and allow Berries to access Contacts."
    );
    denied.name = "ContactPermissionDenied";
    throw denied;
  }

  const response = await Contacts.getContactsAsync({
    fields: [Contacts.Fields.PhoneNumbers, Contacts.Fields.Emails],
    pageSize: 0,
  });

  const rawEntries: Array<{ value: string; displayName: string; kind: "email" | "phone" }> = [];

  for (const contact of response.data || []) {
    const displayName =
      String(contact.name || "").trim() ||
      [contact.firstName, contact.lastName].filter(Boolean).join(" ").trim() ||
      "Phone contact";

    for (const email of contact.emails || []) {
      const normalized = normalizeDiscoveryEmail(email.email);
      if (normalized) rawEntries.push({ value: normalized, displayName, kind: "email" });
    }

    for (const phone of contact.phoneNumbers || []) {
      for (const variant of getPhoneDiscoveryVariants(phone.number)) {
        rawEntries.push({ value: variant, displayName, kind: "phone" });
      }
    }
  }

  const values = unique(rawEntries.map((entry) => `${entry.kind}:${entry.value}`));
  const hashByValue = new Map<string, string>();

  await Promise.all(
    values.map(async (key) => {
      const separator = key.indexOf(":");
      const value = key.slice(separator + 1);
      hashByValue.set(key, await sha256(value));
    })
  );

  const hashes: DeviceContactHash[] = [];
  const seen = new Set<string>();
  for (const entry of rawEntries) {
    const hash = hashByValue.get(`${entry.kind}:${entry.value}`) || "";
    const dedupeKey = `${entry.kind}:${hash}:${entry.displayName}`;
    if (!hash || seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    hashes.push({ hash, displayName: entry.displayName, kind: entry.kind });
  }

  return { hashes, contactCount: response.data?.length || 0 };
}

export async function matchDeviceContacts(): Promise<{
  matches: DeviceContactMatch[];
  contactCount: number;
}> {
  await refreshMyDiscoveryIdentity();
  const { hashes, contactCount } = await createDeviceContactHashes();

  const emailHashes = unique(
    hashes.filter((entry) => entry.kind === "email").map((entry) => entry.hash)
  );
  const phoneHashes = unique(
    hashes.filter((entry) => entry.kind === "phone").map((entry) => entry.hash)
  );
  const nameByHash = new Map<string, string>();
  hashes.forEach((entry) => {
    if (!nameByHash.has(entry.hash)) nameByHash.set(entry.hash, entry.displayName);
  });

  const emailChunks = chunk(emailHashes, HASH_CHUNK_SIZE);
  const phoneChunks = chunk(phoneHashes, HASH_CHUNK_SIZE);
  const iterations = Math.max(emailChunks.length, phoneChunks.length, 1);
  const allRows: ChatDiscoveredUser[] = [];

  for (let index = 0; index < iterations; index += 1) {
    const { data, error } = await supabase.rpc("berries_chat_match_contact_hashes", {
      p_email_hashes: emailChunks[index] || [],
      p_phone_hashes: phoneChunks[index] || [],
    });
    if (error) throw error;
    allRows.push(...((data || []) as ChatDiscoveredUser[]));
  }

  const byUserId = new Map<string, DeviceContactMatch>();
  allRows.forEach((row) => {
    if (!row.user_id || byUserId.has(row.user_id)) return;
    byUserId.set(row.user_id, {
      ...row,
      local_display_name: row.matched_hash
        ? nameByHash.get(row.matched_hash) || null
        : null,
    });
  });

  return {
    matches: Array.from(byUserId.values()).sort((a, b) =>
      String(a.local_display_name || a.full_name || a.username || "").localeCompare(
        String(b.local_display_name || b.full_name || b.username || "")
      )
    ),
    contactCount,
  };
}
