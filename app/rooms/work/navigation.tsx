import React, { useMemo, useState } from "react";
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  Building2,
  Home,
  Menu,
  MessageCircle,
  Plus,
  Shield,
  User,
} from "lucide-react-native";
import RequestScreen from "./my/request";
import RequestListScreen from "./my/list";

type WorkTab = "my" | "department" | "communication" | "admin" | "profile";

type StatCardProps = {
  label: string;
  value: string;
};

function StatCard({ label, value }: StatCardProps) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

type QuickActionProps = {
  title: string;
  subtitle: string;
};

function QuickAction({ title, subtitle }: QuickActionProps) {
  return (
    <View style={styles.quickAction}>
      <Text style={styles.quickActionTitle}>{title}</Text>
      <Text style={styles.quickActionSubtitle}>{subtitle}</Text>
    </View>
  );
}

type FeedCardProps = {
  title: string;
  body: string;
  meta: string;
};

function FeedCard({ title, body, meta }: FeedCardProps) {
  return (
    <View style={styles.feedCard}>
      <Text style={styles.feedTitle}>{title}</Text>
      <Text style={styles.feedBody}>{body}</Text>
      <Text style={styles.feedMeta}>{meta}</Text>
    </View>
  );
}

function TabButton({
  label,
  active,
  onPress,
  icon: Icon,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  icon: React.ComponentType<{ size?: number; color?: string }>;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.tabButton, active && styles.tabButtonActive]}>
      <Icon size={18} color={active ? "#ffffff" : "#6b7280"} />
      <Text style={[styles.tabButtonText, active && styles.tabButtonTextActive]}>{label}</Text>
    </Pressable>
  );
}

export default function WorkNavigationScreen() {
  const [activeTab, setActiveTab] = useState<WorkTab>("my");
  const [showRequest, setShowRequest] = useState(false);
  const [showList, setShowList] = useState(false);

  const headerTitle = useMemo(() => {
    if (showRequest) return "Create Request";
    if (showList) return "My Requests";

    switch (activeTab) {
      case "my":
        return "My Work";
      case "department":
        return "Department";
      case "communication":
        return "Communication";
      case "admin":
        return "Admin";
      case "profile":
        return "Profile";
      default:
        return "Work";
    }
  }, [activeTab, showRequest, showList]);

  const goToTab = (tab: WorkTab) => {
    setShowRequest(false);
    setShowList(false);
    setActiveTab(tab);
  };

  const openRequestList = () => {
    setShowRequest(false);
    setShowList(true);
  };

  const openCreateRequest = () => {
    setShowList(false);
    setShowRequest(true);
  };

  const goBackFromInnerScreen = () => {
    if (showRequest) {
      setShowRequest(false);
      setShowList(true);
      return;
    }

    if (showList) {
      setShowList(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.container}>
        <View style={styles.topBar}>
          <Pressable
            style={styles.menuButton}
            onPress={() => {
              if (showRequest || showList) {
                goBackFromInnerScreen();
              }
            }}
          >
            {showRequest || showList ? (
              <Text style={styles.backButtonText}>←</Text>
            ) : (
              <Menu size={24} color="#111827" />
            )}
          </Pressable>

          <View style={styles.topBarCenter}>
            <Text style={styles.topBarTitle}>BERRIES WORK</Text>
            <Text style={styles.topBarSubtitle}>{headerTitle}</Text>
          </View>

          <Pressable
            style={styles.plusButton}
            onPress={() => {
              if (showList) {
                openCreateRequest();
              }
            }}
          >
            <Plus size={24} color="#ffffff" />
          </Pressable>
        </View>

        {showRequest ? (
          <View style={styles.requestContainer}>
            <RequestScreen onClose={goBackFromInnerScreen} />
          </View>
        ) : showList ? (
          <View style={styles.requestContainer}>
            <RequestListScreen />
          </View>
        ) : (
          <>
            <ScrollView
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              {activeTab === "my" && (
                <>
                  <View style={styles.heroCard}>
                    <Text style={styles.heroTitle}>Welcome back</Text>
                    <Text style={styles.heroSubtitle}>
                      This is your personal work dashboard. From here you will later open your
                      requests, tasks, attendance, schedule, payslips, and profile.
                    </Text>
                  </View>

                  <View style={styles.statsRow}>
                    <StatCard label="Today" value="Clock In --" />
                    <StatCard label="Tasks" value="0 Active" />
                  </View>

                  <View style={styles.statsRow}>
                    <StatCard label="Requests" value="0 Pending" />
                    <StatCard label="Payslips" value="0 Ready" />
                  </View>

                  <Text style={styles.sectionTitle}>Quick Actions</Text>

                  <Pressable onPress={openRequestList}>
                    <QuickAction
                      title="My Requests"
                      subtitle="Open leave, overtime, late clock-in, and other requests"
                    />
                  </Pressable>

                  <QuickAction
                    title="My Tasks"
                    subtitle="See tasks assigned to you and track completion"
                  />
                  <QuickAction
                    title="My Attendance"
                    subtitle="Check clock-in, clock-out, and attendance history"
                  />
                  <QuickAction
                    title="My Profile"
                    subtitle="Open your work profile and employee details"
                  />

                  <Text style={styles.sectionTitle}>Updates</Text>

                  <FeedCard
                    title="Work Room Started"
                    body="Your new Work Room frontend is now connected and ready for the next screens."
                    meta="Now"
                  />
                </>
              )}

              {activeTab === "department" && (
                <>
                  <View style={styles.heroCard}>
                    <Text style={styles.heroTitle}>Department Board</Text>
                    <Text style={styles.heroSubtitle}>
                      This section will later show department notices, task flow, and department
                      help.
                    </Text>
                  </View>

                  <FeedCard
                    title="Department Notices"
                    body="Later this area will show department-only updates from managers."
                    meta="Coming next"
                  />
                  <FeedCard
                    title="Department Tasks"
                    body="We will connect task assignment, proof upload, and manager review here."
                    meta="Coming next"
                  />
                  <FeedCard
                    title="Navigation Help"
                    body="We will later add reporting paths, protocols, and who to ask for help."
                    meta="Coming next"
                  />
                </>
              )}

              {activeTab === "communication" && (
                <>
                  <View style={styles.heroCard}>
                    <Text style={styles.heroTitle}>Communication</Text>
                    <Text style={styles.heroSubtitle}>
                      This section will later hold department chat, announcements, and broadcast
                      messages.
                    </Text>
                  </View>

                  <FeedCard
                    title="Department Chat"
                    body="Manager-to-employee and employee-to-manager communication will live here."
                    meta="Planned"
                  />
                  <FeedCard
                    title="Announcements"
                    body="Company and department announcements will appear here."
                    meta="Planned"
                  />
                </>
              )}

              {activeTab === "admin" && (
                <>
                  <View style={styles.heroCard}>
                    <Text style={styles.heroTitle}>Admin Area</Text>
                    <Text style={styles.heroSubtitle}>
                      This tab is for manager and company controls. For now it is a clean
                      placeholder.
                    </Text>
                  </View>

                  <QuickAction
                    title="Company Requests"
                    subtitle="Review join requests and future company approvals"
                  />
                  <QuickAction title="Payroll" subtitle="Open salary and payslip tools later" />
                  <QuickAction
                    title="Pay Settings"
                    subtitle="Control rates per worker and payment rules"
                  />
                  <QuickAction
                    title="Reports"
                    subtitle="Open reporting and work analytics later"
                  />
                </>
              )}

              {activeTab === "profile" && (
                <>
                  <View style={styles.heroCard}>
                    <Text style={styles.heroTitle}>Work Profile</Text>
                    <Text style={styles.heroSubtitle}>
                      This will later show employee details, company, role, and work documents.
                    </Text>
                  </View>

                  <View style={styles.profileCard}>
                    <Text style={styles.profileLabel}>Name</Text>
                    <Text style={styles.profileValue}>Not connected yet</Text>

                    <Text style={styles.profileLabel}>Company</Text>
                    <Text style={styles.profileValue}>Not connected yet</Text>

                    <Text style={styles.profileLabel}>Role</Text>
                    <Text style={styles.profileValue}>Not connected yet</Text>
                  </View>
                </>
              )}
            </ScrollView>

            <View style={styles.bottomTabs}>
              <TabButton
                label="My"
                icon={Home}
                active={activeTab === "my"}
                onPress={() => goToTab("my")}
              />
              <TabButton
                label="Department"
                icon={Building2}
                active={activeTab === "department"}
                onPress={() => goToTab("department")}
              />
              <TabButton
                label="Chat"
                icon={MessageCircle}
                active={activeTab === "communication"}
                onPress={() => goToTab("communication")}
              />
              <TabButton
                label="Admin"
                icon={Shield}
                active={activeTab === "admin"}
                onPress={() => goToTab("admin")}
              />
              <TabButton
                label="Profile"
                icon={User}
                active={activeTab === "profile"}
                onPress={() => goToTab("profile")}
              />
            </View>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#f3f4f8",
  },
  container: {
    flex: 1,
    backgroundColor: "#f3f4f8",
  },
  topBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e9eaf0",
  },
  menuButton: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: "#f1f3f7",
    alignItems: "center",
    justifyContent: "center",
  },
  backButtonText: {
    fontSize: 26,
    fontWeight: "700",
    color: "#111827",
  },
  topBarCenter: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 12,
  },
  topBarTitle: {
    fontSize: 20,
    fontWeight: "900",
    color: "#0f172a",
    letterSpacing: 0.4,
  },
  topBarSubtitle: {
    marginTop: 4,
    fontSize: 13,
    color: "#6b7280",
    fontWeight: "700",
  },
  plusButton: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: "#081633",
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 130,
  },
  requestContainer: {
    flex: 1,
  },
  heroCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    padding: 20,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#e6e8ef",
  },
  heroTitle: {
    fontSize: 28,
    fontWeight: "900",
    color: "#0f172a",
  },
  heroSubtitle: {
    marginTop: 10,
    fontSize: 15,
    lineHeight: 24,
    color: "#4b5563",
    fontWeight: "500",
  },
  statsRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 12,
  },
  statCard: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e6e8ef",
  },
  statValue: {
    fontSize: 20,
    fontWeight: "900",
    color: "#0f172a",
  },
  statLabel: {
    marginTop: 8,
    fontSize: 14,
    color: "#6b7280",
    fontWeight: "700",
  },
  sectionTitle: {
    marginTop: 12,
    marginBottom: 12,
    fontSize: 18,
    fontWeight: "900",
    color: "#0f172a",
  },
  quickAction: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    padding: 20,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#e6e8ef",
  },
  quickActionTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: "#0f172a",
  },
  quickActionSubtitle: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 23,
    color: "#6b7280",
    fontWeight: "500",
  },
  feedCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    padding: 20,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#e6e8ef",
  },
  feedTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: "#0f172a",
  },
  feedBody: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 23,
    color: "#4b5563",
    fontWeight: "500",
  },
  feedMeta: {
    marginTop: 10,
    fontSize: 13,
    color: "#9ca3af",
    fontWeight: "800",
  },
  profileCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: "#e6e8ef",
  },
  profileLabel: {
    fontSize: 12,
    color: "#6b7280",
    fontWeight: "800",
    marginTop: 10,
  },
  profileValue: {
    marginTop: 5,
    fontSize: 16,
    color: "#0f172a",
    fontWeight: "900",
  },
  bottomTabs: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 12,
    backgroundColor: "#ffffff",
    borderRadius: 22,
    padding: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: "#e6e8ef",
  },
  tabButton: {
    flex: 1,
    borderRadius: 16,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  tabButtonActive: {
    backgroundColor: "#081633",
  },
  tabButtonText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#6b7280",
    textAlign: "center",
  },
  tabButtonTextActive: {
    color: "#ffffff",
  },
});