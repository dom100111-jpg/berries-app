export type ContactRelationshipStatus =
  | "contact"
  | "incoming"
  | "outgoing"
  | "none";

export type ChatDiscoveredUser = {
  user_id: string;
  full_name?: string | null;
  username?: string | null;
  avatar_url?: string | null;
  matched_on?: "email" | "phone" | "qr" | string | null;
  matched_hash?: string | null;
  relationship_status?: ContactRelationshipStatus | string | null;
};

export type ChatContact = {
  user_id: string;
  full_name?: string | null;
  username?: string | null;
  avatar_url?: string | null;
  added_at?: string | null;
};

export type ChatContactRequest = {
  request_id: string;
  direction: "incoming" | "outgoing" | string;
  status: "pending" | "accepted" | "declined" | "cancelled" | string;
  other_user_id: string;
  full_name?: string | null;
  username?: string | null;
  avatar_url?: string | null;
  created_at?: string | null;
};

export type ChatDiscoveryCard = {
  qr_token: string;
  allow_email_search: boolean;
  allow_phone_search: boolean;
  allow_contact_matching: boolean;
  allow_qr_invites: boolean;
};

export type DeviceContactHash = {
  hash: string;
  displayName: string;
  kind: "email" | "phone";
};

export type DeviceContactMatch = ChatDiscoveredUser & {
  local_display_name?: string | null;
};
