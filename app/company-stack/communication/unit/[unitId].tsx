import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../src/lib/supabase";

export default function OpenUnitConversationScreen() {
  const params = useLocalSearchParams<{ unitId?: string | string[] }>();

  const unitId =
    typeof params.unitId === "string"
      ? params.unitId
      : Array.isArray(params.unitId)
      ? params.unitId[0]
      : "";

  const [opening, setOpening] = useState(true);
  const [errorText, setErrorText] = useState("");

  const openUnitConversation = useCallback(async () => {
    try {
      setOpening(true);
      setErrorText("");

      if (!unitId) {
        throw new Error("Missing unit ID.");
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) throw authError;

      const userId = authData.user?.id;

      if (!userId) {
        router.replace("/auth/login");
        return;
      }

      const { data: membership, error: membershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", userId)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (membershipError) throw membershipError;

      if (!membership?.company_id) {
        throw new Error("No active company membership found.");
      }

      const { data: unitMembership, error: unitMembershipError } = await supabase
        .from("company_unit_members")
        .select("id, unit_id, user_id, company_member_id, member_status")
        .eq("unit_id", unitId)
        .eq("company_member_id", membership.id)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (unitMembershipError) throw unitMembershipError;

      if (!unitMembership) {
        throw new Error("You are not an active member of this unit.");
      }

      const { data: rpcData, error: rpcError } = await supabase.rpc(
        "get_or_create_unit_group_conversation",
        {
          p_company_id: membership.company_id,
          p_unit_id: unitId,
        }
      );

      if (rpcError) throw rpcError;

      const conversationId = String(rpcData || "").trim();

      if (!conversationId) {
        throw new Error("Unit conversation was not created.");
      }

      router.replace({
        pathname: "/company-stack/communication/chat/[conversationId]",
        params: { conversationId },
      });
    } catch (error: any) {
      console.log("OPEN UNIT CONVERSATION ERROR:", error);
      setErrorText(error?.message || "Could not open unit conversation.");
      setOpening(false);
    }
  }, [unitId]);

  useEffect(() => {
    openUnitConversation();
  }, [openUnitConversation]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f7fbff" }}>
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 24,
        }}
      >
        {opening && !errorText ? (
          <>
            <ActivityIndicator color="#3556a8" />
            <Text
              style={{
                marginTop: 12,
                color: "#64748b",
                fontWeight: "800",
              }}
            >
              Opening unit chat...
            </Text>
          </>
        ) : (
          <>
            <Text
              style={{
                color: "#b91c1c",
                fontSize: 18,
                fontWeight: "900",
                textAlign: "center",
                marginBottom: 10,
              }}
            >
              Unit chat failed
            </Text>

            <Text
              style={{
                color: "#7f1d1d",
                fontSize: 14,
                fontWeight: "700",
                textAlign: "center",
                lineHeight: 21,
                marginBottom: 18,
              }}
            >
              {errorText}
            </Text>

            <Pressable
              onPress={() => router.back()}
              style={{
                backgroundColor: "#081534",
                paddingHorizontal: 18,
                paddingVertical: 12,
                borderRadius: 14,
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "900" }}>Go Back</Text>
            </Pressable>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}