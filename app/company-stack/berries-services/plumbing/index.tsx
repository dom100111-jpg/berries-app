import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { plumbingService } from "../../../../src/services/PlumbingService";
import { type PlumbingRequest } from "../../../../src/store/usePlumbingStore";
import {
  getPhaseLabel,
  isActive,
  isTerminal,
  normalizeJobPhase,
  type JobPhase,
} from "../../../../src/services/PlumbingStateEngine";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

function statusColor(phase: JobPhase): string {
  const map: Record<string, string> = {
    open: "#f59e0b",
    accepted: "#0f67ff",
    scheduled: "#0f67ff",
    provider_en_route: "#0f67ff",
    provider_arrived: "#0f67ff",
    in_progress: "#10b981",
    provider_completed: "#6366f1",
    customer_confirmed: "#10b981",
    rated: "#84cc16",
    cancelled: "#ef4444",
    expired: "#9ca3af",
    disputed: "#f97316",
  };
  return map[phase] || "#9ca3af";
}

function statusIcon(phase: JobPhase): keyof typeof MaterialCommunityIcons.glyphMap {
  const map: Record<string, keyof typeof MaterialCommunityIcons.glyphMap> = {
    open: "timer-sand",
    accepted: "account-check",
    scheduled: "calendar-clock",
    in_progress: "wrench",
    provider_completed: "check-circle",
    customer_confirmed: "handshake",
    rated: "star",
    cancelled: "cancel",
    expired: "timer-off",
    disputed: "alert-circle",
  };
  return map[phase] || "help-circle";
}

function urgencyIcon(
  urgency: string,
): keyof typeof MaterialCommunityIcons.glyphMap {
  const map: Record<string, keyof typeof MaterialCommunityIcons.glyphMap> = {
    low: "thermometer-low",
    normal: "clock-outline",
    urgent: "alert-circle-outline",
    emergency: "alert-octagon",
  };
  return map[urgency] || "clock-outline";
}

function RequestCard({
  item,
  onPress,
}: {
  item: PlumbingRequest;
  onPress: () => void;
}) {
  const phase = item.status as JobPhase;

  return (
    <Pressable style={styles.card} onPress={onPress}>
      <View style={styles.cardTop}>
        <View
          style={[
            styles.statusBadge,
            { backgroundColor: statusColor(phase) + "18" },
          ]}
        >
          <MaterialCommunityIcons
            name={statusIcon(phase)}
            size={14}
            color={statusColor(phase)}
          />
          <Text style={[styles.statusText, { color: statusColor(phase) }]}>
            {getPhaseLabel(phase)}
          </Text>
        </View>
        <View style={styles.urgencyBadge}>
          <MaterialCommunityIcons
            name={urgencyIcon(item.urgency)}
            size={12}
            color={MUTED}
          />
          <Text style={styles.urgencyText}>{item.urgency.toUpperCase()}</Text>
        </View>
      </View>

      <Text style={styles.problemType} numberOfLines={1}>
        {item.problemType}
      </Text>

      <Text style={styles.address} numberOfLines={1}>
        {"\u{1F4CD}"} {item.address}
      </Text>

      <Text style={styles.meta}>
        {new Date(item.createdAt).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })}
      </Text>
    </Pressable>
  );
}

export default function PlumbingHubScreen() {
  const [requests, setRequests] = useState<PlumbingRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const loadRequests = useCallback(async () => {
    try {
      setLoading(true);
      const rows = await plumbingService.getMyRequests();
      const mapped: PlumbingRequest[] = rows.map((r) => ({
        id: r.id,
        customerId: r.customer_id,
        providerId: r.provider_id,
        status: normalizeJobPhase(r.status),
        address: r.address || "",
        latitude: r.latitude,
        longitude: r.longitude,
        problemType: r.problem_type || "",
        description: r.description || "",
        urgency: r.urgency,
        preferredDate: r.preferred_date,
        preferredTime: r.preferred_time,
        acceptedAt: r.accepted_at,
        startedAt: r.started_at,
        providerCompletedAt: r.provider_completed_at,
        customerConfirmedAt: r.customer_confirmed_at,
        ratedAt: r.rated_at,
        cancelledAt: r.cancelled_at,
        expiredAt: r.expired_at,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }));
      setRequests(mapped);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const activeRequests = requests.filter((r) =>
    isActive(r.status as JobPhase),
  );
  const pastRequests = requests.filter((r) =>
    isTerminal(r.status as JobPhase),
  );

  return (
    <SafeAreaView style={styles.safe}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <Text style={styles.headerTitle}>{"\u{1F6E0}"} Berries Plumbing</Text>
        <View style={styles.backBtn} />
      </View>

      {/* Quick Request Button */}
      <Pressable
        style={styles.requestBigBtn}
        onPress={() =>
          router.push(
            "/company-stack/berries-services/plumbing/request" as any,
          )
        }
      >
        <View style={styles.requestBigIcon}>
          <MaterialCommunityIcons name="wrench" size={28} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.requestBigTitle}>Request a Plumber</Text>
          <Text style={styles.requestBigSub}>
            Get help fast {"\u2014"} leak, clog, burst pipe, etc.
          </Text>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={22} color={MUTED} />
      </Pressable>

      {/* Loading */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={BLUE} />
        </View>
      ) : (
        <View style={styles.lists}>
          {/* Active */}
          {activeRequests.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>Active Requests</Text>
              {activeRequests.map((item) => (
                <RequestCard
                  key={item.id}
                  item={item}
                  onPress={() =>
                    router.push(
                      `/company-stack/berries-services/plumbing/tracking?requestId=${item.id}` as any,
                    )
                  }
                />
              ))}
            </>
          )}

          {/* Past */}
          {pastRequests.length > 0 && (
            <>
              <Text style={[styles.sectionTitle, { marginTop: 20 }]}>
                Past Requests
              </Text>
              {pastRequests.map((item) => (
                <RequestCard
                  key={item.id}
                  item={item}
                  onPress={() =>
                    router.push(
                      `/company-stack/berries-services/plumbing/tracking?requestId=${item.id}` as any,
                    )
                  }
                />
              ))}
            </>
          )}

          {/* Empty */}
          {requests.length === 0 && (
            <View style={styles.emptyState}>
              <MaterialCommunityIcons name="pipe" size={48} color="#cbd5e1" />
              <Text style={styles.emptyTitle}>
                No plumbing requests yet
              </Text>
              <Text style={styles.emptySub}>
                Tap the button above to request your first plumber.
              </Text>
            </View>
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingTop: Platform.OS === "ios" ? 0 : 8,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: TEXT,
  },

  requestBigBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 14,
    marginTop: 14,
    marginBottom: 6,
    padding: 14,
    borderRadius: 20,
    backgroundColor: "#fff",
    borderWidth: 1.5,
    borderColor: BLUE,
    shadowColor: BLUE,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  requestBigIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  requestBigTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: TEXT,
  },
  requestBigSub: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: "700",
    color: MUTED,
  },

  lists: { flex: 1 },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: TEXT,
    paddingHorizontal: 16,
    marginTop: 16,
    marginBottom: 8,
  },

  card: {
    marginHorizontal: 14,
    marginBottom: 10,
    borderRadius: 18,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
    padding: 14,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusText: {
    fontSize: 10,
    fontWeight: "900",
  },
  urgencyBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#f1f5f9",
  },
  urgencyText: {
    fontSize: 8,
    fontWeight: "900",
    color: MUTED,
    letterSpacing: 0.5,
  },
  problemType: {
    fontSize: 14,
    fontWeight: "900",
    color: TEXT,
  },
  address: {
    marginTop: 4,
    fontSize: 11,
    fontWeight: "700",
    color: MUTED,
  },
  meta: {
    marginTop: 6,
    fontSize: 10,
    fontWeight: "600",
    color: "#94a3b8",
  },

  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 30,
    marginTop: 40,
  },
  emptyTitle: {
    marginTop: 14,
    fontSize: 16,
    fontWeight: "900",
    color: TEXT,
  },
  emptySub: {
    marginTop: 6,
    fontSize: 12,
    fontWeight: "700",
    color: MUTED,
    textAlign: "center",
  },
});
