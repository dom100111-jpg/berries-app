import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type ShipmentRow = {
  id: string;
  tracking_code?: string | null;
  title?: string | null;
  package_description?: string | null;
  pickup_name?: string | null;
  pickup_city?: string | null;
  pickup_country?: string | null;
  destination_name?: string | null;
  destination_city?: string | null;
  destination_country?: string | null;
  current_status?: string | null;
  delivery_status?: string | null;
  current_handler_user_id?: string | null;
  assigned_to_user_id?: string | null;
  assigned_driver_id?: string | null;
  previous_handler_user_id?: string | null;
  handover_status?: string | null;
  handover_to_user_id?: string | null;
  delivery_type?: string | null;
  priority?: string | null;
};

type DeliveryProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  service_type?: string | null;
  vehicle_type?: string | null;
  country?: string | null;
  city?: string | null;
  is_available?: boolean | null;
  verification_status?: string | null;
};

type HandoverRow = {
  id: string;
  shipment_id: string;
  from_driver_user_id: string;
  to_driver_user_id: string;
  status?: string | null;
  note?: string | null;
  created_at?: string | null;
};

function formatStatus(value?: string | null) {
  return String(value || "created").replace(/_/g, " ");
}

function formatDate(value?: string | null) {
  if (!value) return "--";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

function Card({
  children,
  title,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: "rgba(255,255,255,0.9)",
        borderRadius: 22,
        borderWidth: 1,
        borderColor: "#dbe7ff",
        padding: 16,
        marginBottom: 14,
      }}
    >
      {title ? (
        <Text
          style={{
            color: "#081534",
            fontSize: 17,
            fontWeight: "900",
            marginBottom: 10,
          }}
        >
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

export default function DeliveryHandoverScreen() {
  const params = useLocalSearchParams<{
    shipmentId?: string | string[];
    deliveryId?: string | string[];
  }>();

  const paramShipmentId =
    (Array.isArray(params.shipmentId) ? params.shipmentId[0] : params.shipmentId) ||
    (Array.isArray(params.deliveryId) ? params.deliveryId[0] : params.deliveryId) ||
    "";

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [currentUserId, setCurrentUserId] = useState("");
  const [shipments, setShipments] = useState<ShipmentRow[]>([]);
  const [selectedShipment, setSelectedShipment] = useState<ShipmentRow | null>(null);
  const [drivers, setDrivers] = useState<DeliveryProfileRow[]>([]);
  const [selectedDriver, setSelectedDriver] = useState<DeliveryProfileRow | null>(null);
  const [handoverNote, setHandoverNote] = useState("");
  const [handoverRequests, setHandoverRequests] = useState<HandoverRow[]>([]);
  const [search, setSearch] = useState("");

  const filteredDrivers = useMemo(() => {
    const q = search.trim().toLowerCase();

    return drivers.filter((driver) => {
      if (driver.user_id === currentUserId) return false;
      if (!q) return true;

      return (
        String(driver.display_name || "").toLowerCase().includes(q) ||
        String(driver.city || "").toLowerCase().includes(q) ||
        String(driver.country || "").toLowerCase().includes(q) ||
        String(driver.vehicle_type || "").toLowerCase().includes(q)
      );
    });
  }, [drivers, search, currentUserId]);

  const openJob = (shipmentId: string) => {
    router.push({
      pathname: "/company-stack/delivery-driver-job",
      params: {
        shipmentId,
        deliveryId: shipmentId,
      },
    });
  };

  const ensureDeliveryChat = async (shipmentId: string, driverUserId?: string) => {
    const { data: existingChat, error: existingError } = await supabase
      .from("delivery_chats")
      .select("id")
      .eq("shipment_id", shipmentId)
      .maybeSingle();

    if (existingError) throw existingError;

    if (existingChat?.id) {
      if (driverUserId) {
        const { error: updateChatError } = await supabase
          .from("delivery_chats")
          .update({
            driver_user_id: driverUserId,
          })
          .eq("id", existingChat.id);

        if (updateChatError) throw updateChatError;
      }

      return existingChat.id as string;
    }

    const { data: shipmentRow, error: shipmentError } = await supabase
      .from("shipments")
      .select("id, order_id, buyer_user_id, seller_user_id, current_handler_user_id")
      .eq("id", shipmentId)
      .maybeSingle();

    if (shipmentError) throw shipmentError;
    if (!shipmentRow) return "";

    const { data: createdChat, error: createError } = await supabase
      .from("delivery_chats")
      .insert({
        shipment_id: shipmentId,
        order_id: (shipmentRow as any).order_id || null,
        buyer_user_id: (shipmentRow as any).buyer_user_id || null,
        seller_user_id: (shipmentRow as any).seller_user_id || null,
        driver_user_id:
          driverUserId || (shipmentRow as any).current_handler_user_id || null,
        created_at: new Date().toISOString(),
      })
      .select("id")
      .single();

    if (createError) {
      const duplicate =
        String(createError.message || "").includes("duplicate key") ||
        String(createError.code || "") === "23505";

      if (duplicate) {
        const { data: retryChat, error: retryError } = await supabase
          .from("delivery_chats")
          .select("id")
          .eq("shipment_id", shipmentId)
          .maybeSingle();

        if (retryError) throw retryError;

        if (retryChat?.id && driverUserId) {
          const { error: updateRetryError } = await supabase
            .from("delivery_chats")
            .update({
              driver_user_id: driverUserId,
            })
            .eq("id", retryChat.id);

          if (updateRetryError) throw updateRetryError;
        }

        return retryChat?.id || "";
      }

      throw createError;
    }

    return createdChat?.id || "";
  };

  const loadData = async () => {
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;

      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setCurrentUserId(user.id);

      const { data: handoverRows, error: handoverError } = await supabase
        .from("delivery_handover_requests")
        .select("*")
        .or(`from_driver_user_id.eq.${user.id},to_driver_user_id.eq.${user.id}`)
        .order("created_at", { ascending: false })
        .limit(30);

      if (handoverError) throw handoverError;

      const safeHandovers = (handoverRows || []) as HandoverRow[];
      setHandoverRequests(safeHandovers);

      const handoverShipmentIds = safeHandovers
        .map((item) => item.shipment_id)
        .filter(Boolean);

      const { data: assignedRows, error: shipmentError } = await supabase
        .from("shipments")
        .select("*")
        .or(
          `assigned_to_user_id.eq.${user.id},assigned_driver_id.eq.${user.id},current_handler_user_id.eq.${user.id},handover_to_user_id.eq.${user.id}`
        )
        .order("created_at", { ascending: false });

      if (shipmentError) throw shipmentError;

      let mergedShipments = ((assignedRows || []) as ShipmentRow[]) || [];

      if (handoverShipmentIds.length > 0) {
        const { data: handoverShipmentRows, error: handoverShipmentError } =
          await supabase.from("shipments").select("*").in("id", handoverShipmentIds);

        if (handoverShipmentError) throw handoverShipmentError;

        const extraShipments = ((handoverShipmentRows || []) as ShipmentRow[]) || [];
        const map = new Map<string, ShipmentRow>();

        [...mergedShipments, ...extraShipments].forEach((item) => {
          if (item?.id) map.set(item.id, item);
        });

        mergedShipments = Array.from(map.values());
      }

      setShipments(mergedShipments);

      const preselected =
        mergedShipments.find((item) => item.id === paramShipmentId) ||
        mergedShipments[0] ||
        null;

      setSelectedShipment(preselected);

      const { data: driverRows, error: driverError } = await supabase
        .from("delivery_profiles")
        .select("*")
        .eq("is_available", true)
        .order("display_name", { ascending: true });

      if (driverError) throw driverError;

      setDrivers((driverRows || []) as DeliveryProfileRow[]);
    } catch (err: any) {
      Alert.alert("Load failed", err?.message || "Could not load handover screen.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [paramShipmentId]);
    const createHandover = async () => {
    try {
      if (!selectedShipment) {
        Alert.alert("Missing package", "Choose the package you want to hand over.");
        return;
      }

      if (!selectedDriver) {
        Alert.alert("Missing driver", "Choose the driver who will receive the package.");
        return;
      }

      if (!currentUserId) return;

      if (selectedDriver.user_id === currentUserId) {
        Alert.alert("Wrong driver", "You cannot hand over the package to yourself.");
        return;
      }

      setSubmitting(true);

      const now = new Date().toISOString();

      const { data: handoverRow, error: handoverError } = await supabase
        .from("delivery_handover_requests")
        .insert({
          shipment_id: selectedShipment.id,
          from_driver_user_id: currentUserId,
          to_driver_user_id: selectedDriver.user_id,
          status: "pending",
          note: handoverNote || null,
          created_at: now,
        })
        .select("*")
        .single();

      if (handoverError) throw handoverError;

      const { error: shipmentError } = await supabase
        .from("shipments")
        .update({
          handover_status: "pending",
          handover_to_user_id: selectedDriver.user_id,
          current_status: "handover_pending",
          delivery_status: "handover_pending",
          updated_at: now,
        })
        .eq("id", selectedShipment.id);

      if (shipmentError) throw shipmentError;

      await supabase.from("shipment_events").insert({
        shipment_id: selectedShipment.id,
        event_type: "handover_pending",
        event_title: "Handover requested",
        event_note:
          handoverNote ||
          `Package handover requested to ${
            selectedDriver.display_name || "another driver"
          }.`,
        actor_user_id: currentUserId,
        visible_to_customer: true,
        created_at: now,
      });

      const chatId = await ensureDeliveryChat(
        selectedShipment.id,
        selectedShipment.current_handler_user_id || currentUserId
      );

      if (chatId) {
        await supabase.from("delivery_chat_messages").insert({
          chat_id: chatId,
          sender_id: currentUserId,
          message_type: "system",
          message_text: `🔁 Handover requested to ${
            selectedDriver.display_name || "another driver"
          }.`,
          translated_text: null,
          created_at: now,
        });
      }

      setHandoverNote("");
      setSelectedDriver(null);
      setHandoverRequests((prev) => [handoverRow as HandoverRow, ...prev]);

      Alert.alert("Handover requested", "The next driver can now accept this package.", [
        {
          text: "Open Job",
          onPress: () => openJob(selectedShipment.id),
        },
        { text: "OK" },
      ]);

      loadData();
    } catch (err: any) {
      Alert.alert("Handover failed", err?.message || "Could not create handover.");
    } finally {
      setSubmitting(false);
    }
  };

const acceptHandover = async (handover: HandoverRow) => {
  try {
    if (!currentUserId) return;

    setSubmitting(true);

    const now = new Date().toISOString();

    const { error: handoverError } = await supabase
      .from("delivery_handover_requests")
      .update({
        status: "accepted",
        accepted_at: now,
      })
      .eq("id", handover.id)
      .eq("to_driver_user_id", currentUserId);

    if (handoverError) throw handoverError;

    const { error: shipmentError } = await supabase
      .from("shipments")
      .update({
        previous_handler_user_id: handover.from_driver_user_id,
        current_handler_user_id: currentUserId,
        assigned_to_user_id: currentUserId,
        assigned_driver_id: currentUserId,
        handover_status: "accepted",
        handover_to_user_id: null,
        current_status: "accepted",
        delivery_status: "accepted",
        updated_at: now,
      })
      .eq("id", handover.shipment_id);

    if (shipmentError) throw shipmentError;

    await supabase.from("shipment_events").insert({
      shipment_id: handover.shipment_id,
      event_type: "handover_accepted",
      event_title: "New driver accepted handover",
      event_note: "The package is now with the new delivery handler.",
      actor_user_id: currentUserId,
      visible_to_customer: true,
      created_at: now,
    });

    const chatId = await ensureDeliveryChat(handover.shipment_id, currentUserId);

    if (chatId) {
      await supabase
        .from("delivery_chats")
        .update({
          driver_user_id: currentUserId,
        })
        .eq("id", chatId);

      await supabase.from("delivery_chat_messages").insert({
        chat_id: chatId,
        sender_id: currentUserId,
        message_type: "system",
        message_text: "🚚 New driver has taken over your delivery.",
        translated_text: null,
        created_at: now,
      });
    }

    Alert.alert("Accepted", "This package is now assigned to you.", [
      {
        text: "Open Job",
        onPress: () => openJob(handover.shipment_id),
      },
      { text: "OK", onPress: loadData },
    ]);

    loadData();
  } catch (err: any) {
    Alert.alert("Accept failed", err?.message || "Could not accept handover.");
  } finally {
    setSubmitting(false);
  }
};

  const rejectHandover = async (handover: HandoverRow) => {
    try {
      setSubmitting(true);

      const now = new Date().toISOString();

      const { error } = await supabase
        .from("delivery_handover_requests")
        .update({
          status: "rejected",
          rejected_at: now,
        })
        .eq("id", handover.id)
        .eq("to_driver_user_id", currentUserId);

      if (error) throw error;

      await supabase
        .from("shipments")
        .update({
          handover_status: "rejected",
          handover_to_user_id: null,
          current_status: "handover_rejected",
          delivery_status: "handover_rejected",
          updated_at: now,
        })
        .eq("id", handover.shipment_id);

      await supabase.from("shipment_events").insert({
        shipment_id: handover.shipment_id,
        event_type: "handover_rejected",
        event_title: "Handover rejected",
        event_note: "The handover was rejected by the next delivery person.",
        actor_user_id: currentUserId,
        visible_to_customer: true,
        created_at: now,
      });

      const chatId = await ensureDeliveryChat(handover.shipment_id);

      if (chatId) {
        await supabase.from("delivery_chat_messages").insert({
          chat_id: chatId,
          sender_id: currentUserId,
          message_type: "system",
          message_text: "❌ Handover rejected.",
          translated_text: null,
          created_at: now,
        });
      }

      Alert.alert("Rejected", "The handover was rejected.");
      loadData();
    } catch (err: any) {
      Alert.alert("Reject failed", err?.message || "Could not reject handover.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#081534" />
          <Text style={{ marginTop: 10, color: "#64748b", fontWeight: "800" }}>
            Loading handover...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
            }}
          />
        }
        contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company-stack/delivery-driver");
          }}
          style={{
            alignSelf: "flex-start",
            backgroundColor: "#ffffff",
            borderWidth: 1,
            borderColor: "#e5e7eb",
            borderRadius: 14,
            paddingHorizontal: 14,
            paddingVertical: 10,
            marginBottom: 14,
          }}
        >
          <Text style={{ color: "#111827", fontWeight: "900" }}>← Back</Text>
        </Pressable>

        <View
          style={{
            backgroundColor: "#081534",
            borderRadius: 28,
            padding: 18,
            marginBottom: 16,
          }}
        >
          <Text style={{ color: "#cbd5e1", fontSize: 12, fontWeight: "900" }}>
            DELIVERY HANDOVER
          </Text>
          <Text
            style={{
              color: "#ffffff",
              fontSize: 28,
              fontWeight: "900",
              marginTop: 6,
            }}
          >
            Transfer Package
          </Text>
          <Text style={{ color: "#dbeafe", fontWeight: "700", marginTop: 6 }}>
            Hand a package to another available delivery person.
          </Text>
        </View>

        <Card title="Choose Package">
          {shipments.length === 0 ? (
            <Text style={{ color: "#64748b", fontWeight: "700" }}>
              You have no active packages to hand over.
            </Text>
          ) : (
            shipments.map((shipment) => {
              const active = selectedShipment?.id === shipment.id;
              return (
                <Pressable
                  key={shipment.id}
                  onPress={() => setSelectedShipment(shipment)}
                  style={{
                    backgroundColor: active ? "#081534" : "#ffffff",
                    borderWidth: 1,
                    borderColor: active ? "#081534" : "#dbe7ff",
                    borderRadius: 16,
                    padding: 12,
                    marginBottom: 10,
                  }}
                >
                  <Text
                    style={{
                      color: active ? "#ffffff" : "#081534",
                      fontWeight: "900",
                      fontSize: 15,
                    }}
                  >
                    {shipment.title || shipment.tracking_code || "Package"}
                  </Text>
                  <Text
                    style={{
                      color: active ? "#dbeafe" : "#64748b",
                      fontWeight: "700",
                      marginTop: 4,
                    }}
                  >
                    {shipment.pickup_city || "--"} → {shipment.destination_city || "--"}
                  </Text>
                  <Text
                    style={{
                      color: active ? "#bfdbfe" : "#64748b",
                      fontWeight: "800",
                      marginTop: 4,
                      textTransform: "capitalize",
                    }}
                  >
                    {formatStatus(shipment.delivery_status || shipment.current_status)}
                  </Text>

                  <Pressable
                    onPress={() => openJob(shipment.id)}
                    style={{
                      marginTop: 10,
                      backgroundColor: active ? "rgba(255,255,255,0.18)" : "#eef4ff",
                      borderRadius: 14,
                      paddingVertical: 10,
                      alignItems: "center",
                    }}
                  >
                    <Text
                      style={{
                        color: active ? "#ffffff" : "#081534",
                        fontWeight: "900",
                        fontSize: 13,
                      }}
                    >
                      Open Package
                    </Text>
                  </Pressable>
                </Pressable>
              );
            })
          )}
        </Card>

        <Card title="Choose Next Driver">
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search driver, city, vehicle..."
            placeholderTextColor="#94a3b8"
            style={{
              backgroundColor: "#ffffff",
              borderWidth: 1,
              borderColor: "#dbe7ff",
              borderRadius: 16,
              paddingHorizontal: 12,
              paddingVertical: 12,
              color: "#111827",
              fontWeight: "700",
              marginBottom: 12,
            }}
          />

          {filteredDrivers.length === 0 ? (
            <Text style={{ color: "#64748b", fontWeight: "700" }}>
              No available drivers found.
            </Text>
          ) : (
            filteredDrivers.map((driver) => {
              const active = selectedDriver?.user_id === driver.user_id;
              return (
                <Pressable
                  key={driver.id}
                  onPress={() => setSelectedDriver(driver)}
                  style={{
                    backgroundColor: active ? "#dcfce7" : "#ffffff",
                    borderWidth: 1,
                    borderColor: active ? "#16a34a" : "#dbe7ff",
                    borderRadius: 16,
                    padding: 12,
                    marginBottom: 10,
                  }}
                >
                  <Text style={{ color: "#081534", fontWeight: "900", fontSize: 15 }}>
                    {driver.display_name || "Delivery person"}
                  </Text>
                  <Text style={{ color: "#64748b", fontWeight: "700", marginTop: 3 }}>
                    {[driver.city, driver.country].filter(Boolean).join(", ") || "--"}
                  </Text>
                  <Text style={{ color: "#64748b", fontWeight: "700", marginTop: 3 }}>
                    {String(driver.vehicle_type || "vehicle not set").replace(/_/g, " ")}
                  </Text>
                </Pressable>
              );
            })
          )}
        </Card>

        <Card title="Handover Note">
          <TextInput
            value={handoverNote}
            onChangeText={setHandoverNote}
            placeholder="Example: Meet me at the station / Package is fragile / Customer is waiting..."
            placeholderTextColor="#94a3b8"
            multiline
            style={{
              minHeight: 90,
              backgroundColor: "#ffffff",
              borderWidth: 1,
              borderColor: "#dbe7ff",
              borderRadius: 16,
              padding: 12,
              color: "#111827",
              fontWeight: "700",
              textAlignVertical: "top",
            }}
          />
        </Card>

        <Pressable
          onPress={createHandover}
          disabled={submitting || !selectedShipment || !selectedDriver}
          style={{
            backgroundColor: "#081534",
            borderRadius: 18,
            paddingVertical: 16,
            alignItems: "center",
            opacity: submitting || !selectedShipment || !selectedDriver ? 0.55 : 1,
            marginBottom: 18,
          }}
        >
          {submitting ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={{ color: "#ffffff", fontWeight: "900", fontSize: 15 }}>
              Request Handover
            </Text>
          )}
        </Pressable>

        <Card title={`Handover Requests (${handoverRequests.length})`}>
          {handoverRequests.length === 0 ? (
            <Text style={{ color: "#64748b", fontWeight: "700" }}>
              No handover requests yet.
            </Text>
          ) : (
            handoverRequests.map((request) => {
              const incoming = request.to_driver_user_id === currentUserId;
              const pending = request.status === "pending";
              const accepted = request.status === "accepted";

              return (
                <View
                  key={request.id}
                  style={{
                    backgroundColor: "#ffffff",
                    borderWidth: 1,
                    borderColor: "#dbe7ff",
                    borderRadius: 16,
                    padding: 12,
                    marginBottom: 10,
                  }}
                >
                  <Text style={{ color: "#081534", fontWeight: "900" }}>
                    {incoming ? "Incoming handover" : "Outgoing handover"}
                  </Text>
                  <Text style={{ color: "#64748b", fontWeight: "700", marginTop: 4 }}>
                    Status: {formatStatus(request.status)}
                  </Text>
                  <Text style={{ color: "#64748b", fontWeight: "700", marginTop: 4 }}>
                    Created: {formatDate(request.created_at)}
                  </Text>
                  {!!request.note ? (
                    <Text style={{ color: "#475569", fontWeight: "700", marginTop: 6 }}>
                      {request.note}
                    </Text>
                  ) : null}

                  {incoming && pending ? (
                    <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
                      <Pressable
                        onPress={() => acceptHandover(request)}
                        disabled={submitting}
                        style={{
                          flex: 1,
                          backgroundColor: "#16a34a",
                          borderRadius: 14,
                          paddingVertical: 12,
                          alignItems: "center",
                        }}
                      >
                        <Text style={{ color: "#ffffff", fontWeight: "900" }}>
                          Accept
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => rejectHandover(request)}
                        disabled={submitting}
                        style={{
                          flex: 1,
                          backgroundColor: "#fee2e2",
                          borderRadius: 14,
                          paddingVertical: 12,
                          alignItems: "center",
                        }}
                      >
                        <Text style={{ color: "#991b1b", fontWeight: "900" }}>
                          Reject
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}

                  {accepted ? (
                    <Pressable
                      onPress={() => openJob(request.shipment_id)}
                      style={{
                        marginTop: 12,
                        backgroundColor: "#081534",
                        borderRadius: 14,
                        paddingVertical: 12,
                        alignItems: "center",
                      }}
                    >
                      <Text style={{ color: "#ffffff", fontWeight: "900" }}>
                        Open Package
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })
          )}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}