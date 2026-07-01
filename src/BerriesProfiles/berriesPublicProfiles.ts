// src/BerriesProfiles/berriesPublicProfiles.ts
// BERRIES / PARIS PUBLIC PROFILE HELPER
// Use this for comments, replies, likes, DMs, and public user previews.
// Do NOT use transport_provider_profiles for normal comment avatars.
// transport_provider_profiles is only for ride/driver/provider details.

import { supabase } from "../lib/supabase";

export type BerriesPublicProfile = {
  id?: string | null;
  user_id?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  username?: string | null;
  email?: string | null;
  bio?: string | null;
  avatar_url?: string | null;
  profile_image_url?: string | null;
  photo_url?: string | null;
};

export function berriesProfileName(profile?: BerriesPublicProfile | null, fallback = "Berries user") {
  return (
    profile?.display_name ||
    profile?.full_name ||
    profile?.username ||
    fallback
  );
}

export function berriesProfileAvatar(profile?: BerriesPublicProfile | null) {
  return (
    profile?.avatar_url ||
    profile?.profile_image_url ||
    profile?.photo_url ||
    ""
  );
}

export async function fetchBerriesPublicProfiles(userIds: string[]) {
  const uniqueIds = Array.from(
    new Set(userIds.map((id) => String(id || "").trim()).filter(Boolean))
  );

  const map: Record<string, BerriesPublicProfile> = {};

  if (!uniqueIds.length) return map;

  const { data, error } = await supabase
    .from("berries_public_profiles_view")
    .select(
      "id,user_id,full_name,display_name,username,email,bio,avatar_url,profile_image_url,photo_url"
    )
    .in("user_id", uniqueIds);

  if (error) throw error;

  for (const profile of (data || []) as BerriesPublicProfile[]) {
    if (profile.user_id) map[String(profile.user_id)] = profile;
    if (profile.id) map[String(profile.id)] = profile;
  }

  return map;
}

/*
HOW TO USE IN feed-comments.tsx

1) Import:

import {
  BerriesPublicProfile,
  berriesProfileAvatar,
  berriesProfileName,
  fetchBerriesPublicProfiles,
} from "../../../src/BerriesProfiles/berriesPublicProfiles";

2) State:

const [profilesByUser, setProfilesByUser] = useState<Record<string, BerriesPublicProfile>>({});

3) After loading comments:

const userIds = comments.map((item) => item.user_id).filter(Boolean) as string[];
const profileMap = await fetchBerriesPublicProfiles(userIds);
setProfilesByUser(profileMap);

4) Render each comment:

const profile = item.user_id ? profilesByUser[item.user_id] : null;
const name = berriesProfileName(profile);
const avatar = berriesProfileAvatar(profile);

{avatar ? (
  <Image source={{ uri: avatar }} style={styles.avatar} />
) : (
  <Icon name="account" size={16} color="#fff" />
)}

<Text>{name}</Text>

RULE:
- Comment avatar/name = berries_public_profiles_view
- Provider/service badge = berries_service_providers
- Ride driver documents = transport_provider_profiles / transport_driver_verifications
*/
