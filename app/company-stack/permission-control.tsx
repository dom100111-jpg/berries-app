import { supabase } from "../../src/lib/supabase";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type ModuleRow = {
  module_key: string;
  module_name: string;
  is_enabled: boolean;
};

type PermissionRow = {
  role: string;
  module_key: string;
  can_view: boolean;
  can_create: boolean;
  can_edit: boolean;
  can_delete: boolean;
};

const ROLES = ["ceo", "director", "manager", "hr", "employee"];

export default function PermissionControlScreen() {
  const [loading, setLoading] = useState(true);
  const [companyId, setCompanyId] = useState("");
  const [modules, setModules] = useState<ModuleRow[]>([]);
  const [permissions, setPermissions] = useState<PermissionRow[]>([]);

  const load = async () => {
    try {
      setLoading(true);

      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;

      const { data: member } = await supabase
        .from("company_members")
        .select("company_id")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (!member?.company_id) return;

      setCompanyId(member.company_id);

      // modules
      const { data: moduleRows } = await supabase
        .from("company_modules")
        .select("module_key, module_name, is_enabled")
        .eq("company_id", member.company_id)
        .eq("is_enabled", true);

      setModules(moduleRows || []);

      // permissions
      const { data: permRows } = await supabase
        .from("company_permissions")
        .select("*")
        .eq("company_id", member.company_id);

      setPermissions(permRows || []);

      setLoading(false);
    } catch {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const getPermission = (role: string, module_key: string) => {
    return permissions.find(
      (p) => p.role === role && p.module_key === module_key
    );
  };

  const toggle = async (
    role: string,
    module_key: string,
    field: "can_view" | "can_create" | "can_edit" | "can_delete"
  ) => {
    const existing = getPermission(role, module_key);

    if (!existing) return;

    const newValue = !existing[field];

    await supabase
      .from("company_permissions")
      .update({ [field]: newValue })
      .eq("company_id", companyId)
      .eq("role", role)
      .eq("module_key", module_key);

    load();
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1 }}>
        <ActivityIndicator style={{ marginTop: 40 }} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
      <ScrollView style={{ padding: 16 }}>
        <Text style={{ fontSize: 24, fontWeight: "900", marginBottom: 16 }}>
          Permissions
        </Text>

        {modules.map((mod) => (
          <View
            key={mod.module_key}
            style={{
              backgroundColor: "#fff",
              padding: 14,
              borderRadius: 16,
              marginBottom: 14,
            }}
          >
            <Text style={{ fontWeight: "900", marginBottom: 10 }}>
              {mod.module_name}
            </Text>

            {ROLES.map((role) => {
              const perm = getPermission(role, mod.module_key);

              return (
                <View
                  key={role}
                  style={{
                    marginBottom: 10,
                  }}
                >
                  <Text style={{ fontSize: 12, marginBottom: 4 }}>
                    {role}
                  </Text>

                  <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                    {["can_view", "can_create", "can_edit", "can_delete"].map(
                      (field) => {
                        const active = perm?.[field as keyof PermissionRow];

                        return (
                          <Pressable
                            key={field}
                            onPress={() =>
                              toggle(
                                role,
                                mod.module_key,
                                field as any
                              )
                            }
                            style={{
                              paddingHorizontal: 10,
                              paddingVertical: 6,
                              borderRadius: 12,
                              backgroundColor: active
                                ? "#081534"
                                : "#eef4ff",
                              marginRight: 6,
                              marginBottom: 6,
                            }}
                          >
                            <Text
                              style={{
                                color: active ? "#fff" : "#081534",
                                fontSize: 11,
                                fontWeight: "700",
                              }}
                            >
                              {field.replace("can_", "")}
                            </Text>
                          </Pressable>
                        );
                      }
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}