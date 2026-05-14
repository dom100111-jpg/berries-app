import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Location from "expo-location";
import * as ImagePicker from "expo-image-picker";
import {
  checkInsideWorkLocation,
  requestCurrentGPS,
} from "../../src/lib/location";

let BleManager: any = null;
try {
  BleManager = require("react-native-ble-plx").BleManager;
} catch (_) {
  BleManager = null;
}

const BLE_TARGET_NAME = "MyClock-BLE";
const BLE_RSSI_THRESHOLD = -75;

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type WorkAttendanceDayRow = {
  id: string;
  user_id: string;
  company_id: string;
  work_date: string;
  total_sessions: number;
  total_minutes: number;
  first_clock_in_at: string | null;
  last_clock_out_at: string | null;
  day_status: string;
  review_status: string;
  notes: string | null;
};

type WorkAttendanceSessionRow = {
  id: string;
  day_id: string | null;
  user_id: string;
  company_id: string;
  work_date: string;
  shift_id: string | null;
  session_number: number;
  clock_in_at: string | null;
  clock_out_at: string | null;
  session_status: string;
  review_status: string;
  clock_in_selfie_url: string | null;
  clock_out_selfie_url: string | null;
  clock_in_lat: number | null;
  clock_in_lng: number | null;
  clock_out_lat: number | null;
  clock_out_lng: number | null;
  clock_in_distance_m: number | null;
  clock_out_distance_m: number | null;
  notes: string | null;
};

type WorkPaySettingsRow = {
  id: string;
  company_id: string;
  user_id: string;
  pay_type: "hourly" | "daily" | "monthly";
  hourly_rate: number;
  daily_rate: number;
  monthly_salary: number;
  currency: string;
  overtime_hourly_rate: number;
  late_grace_minutes: number;
  auto_pay_from_attendance: boolean;
  is_active: boolean;
  notes: string | null;
};

type WorkPayrollPeriodRow = {
  id: string;
  company_id: string;
  user_id: string;
  period_start: string;
  period_end: string;
  currency: string;
  pay_type: "hourly" | "daily" | "monthly";
  regular_minutes: number;
  overtime_minutes: number;
  working_days: number;
  paid_days: number;
  unpaid_days: number;
  gross_pay: number;
  overtime_pay: number;
  bonus_pay: number;
  deduction_pay: number;
  net_pay: number;
  payroll_status: "draft" | "confirmed" | "paid";
  notes: string | null;
};

type WorkShiftRow = {
  id: string;
  company_id: string;
  department_id?: string | null;
  worker_user_id?: string | null;
  shift_date?: string | null;
  title?: string | null;
  notes?: string | null;
  pdf_url?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  name?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  break_minutes?: number | null;
  is_active?: boolean | null;
};

type WorkEmployeeScheduleRow = {
  id: string;
  company_id: string;
  user_id: string;
  shift_id: string;
  work_date: string;
  created_at?: string | null;
  updated_at?: string | null;
  shift?: WorkShiftRow | null;
};

type ClockRuleCheck = {
  ok: boolean;
  tooEarly: boolean;
  late: boolean;
  onTime: boolean;
  earlyWindowMinutes: number | null;
  shiftStartMinutes: number | null;
  shiftEndMinutes: number | null;
  minutesEarly: number;
  minutesLate: number;
  allowedFromMinutes: number | null;
};

type WorkLocationRow = {
  id: string;
  company_id: string;
  name: string;
  address?: string | null;
  latitude: number;
  longitude: number;
  radius_meters: number;
  location_type?: string | null;
  is_active?: boolean | null;
};

const DEFAULT_EARLY_CLOCK_IN_MINUTES = 30;
const DEFAULT_LATE_GRACE_MINUTES = 10;

// ─── COMPACT MINI STAT ────────────────────────────────────────────────────────
function CompactStat({
  label,
  value,
  subValue,
}: {
  label: string;
  value: string;
  subValue?: string;
}) {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#ffffff",
        borderRadius: 14,
        paddingVertical: 10,
        paddingHorizontal: 10,
        borderWidth: 1,
        borderColor: "#e5e7eb",
        alignItems: "center",
        minWidth: 0,
      }}
    >
      <Text
        style={{ fontSize: 15, fontWeight: "900", color: "#0f172a", textAlign: "center" }}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
      <Text
        style={{ fontSize: 10, fontWeight: "700", color: "#6b7280", marginTop: 2, textAlign: "center" }}
        numberOfLines={1}
      >
        {label}
      </Text>
      {!!subValue && (
        <Text
          style={{ fontSize: 9, color: "#94a3b8", marginTop: 1, textAlign: "center" }}
          numberOfLines={1}
        >
          {subValue}
        </Text>
      )}
    </View>
  );
}

// ─── COLLAPSIBLE SECTION ──────────────────────────────────────────────────────
function CollapsibleSection({
  title,
  children,
  defaultOpen = false,
  useDots = false,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  useDots?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <View
      style={{
        backgroundColor: "#ffffff",
        borderRadius: 20,
        borderWidth: 1,
        borderColor: "#e5e7eb",
        marginBottom: 12,
        overflow: "hidden",
      }}
    >
      <Pressable
        onPress={() => setOpen((v) => !v)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 16,
          paddingVertical: 13,
        }}
      >
        <Text
          style={{
            fontSize: 14,
            fontWeight: "900",
            color: "#0f172a",
            flex: 1,
          }}
        >
          {title}
        </Text>

        {useDots ? (
          <Text
            style={{
              fontSize: 18,
              fontWeight: "900",
              color: "#6b7280",
              letterSpacing: 2,
            }}
          >
            {open ? "x" : "..."}
          </Text>
        ) : (
          <Text
            style={{
              fontSize: 13,
              color: "#6b7280",
              transform: [{ rotate: open ? "0deg" : "-90deg" }],
              fontWeight: "900",
            }}
          >
            v
          </Text>
        )}
      </Pressable>

      {open && <View style={{ paddingHorizontal: 16, paddingBottom: 14 }}>{children}</View>}
    </View>
  );
}

// ─── INFO PILL ────────────────────────────────────────────────────────────────
function InfoPill({ text, bg, color }: { text: string; bg: string; color: string }) {
  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 999,
        backgroundColor: bg,
      }}
    >
      <Text style={{ color, fontSize: 11, fontWeight: "900", textTransform: "capitalize" }}>
        {text}
      </Text>
    </View>
  );
}

// ─── MAIN SCREEN ──────────────────────────────────────────────────────────────
export default function MeClockScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [clockingIn, setClockingIn] = useState(false);
  const [clockingOut, setClockingOut] = useState(false);

  const [bleNearby, setBleNearby] = useState(false);
  const bleManagerRef = useRef<any>(null);

  const [paySettings, setPaySettings] = useState<WorkPaySettingsRow | null>(null);
  const [currentPayroll, setCurrentPayroll] = useState<WorkPayrollPeriodRow | null>(null);
  const [liveNow, setLiveNow] = useState(Date.now());
  const [liveTodayPay, setLiveTodayPay] = useState(0);
  const [monthEstimatedPay, setMonthEstimatedPay] = useState(0);

  const [currentUserId, setCurrentUserId] = useState("");
  const [companyMember, setCompanyMember] = useState<CompanyMemberRow | null>(null);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [todayDay, setTodayDay] = useState<WorkAttendanceDayRow | null>(null);
  const [todaySessions, setTodaySessions] = useState<WorkAttendanceSessionRow[]>([]);
  const [recentDays, setRecentDays] = useState<WorkAttendanceDayRow[]>([]);
  const [todaySchedules, setTodaySchedules] = useState<WorkEmployeeScheduleRow[]>([]);
  const [selectedSchedule, setSelectedSchedule] = useState<WorkEmployeeScheduleRow | null>(null);

  const [clockInImageUrl, setClockInImageUrl] = useState("");
  const [clockOutImageUrl, setClockOutImageUrl] = useState("");
  const [errorText, setErrorText] = useState("");
  const [showStatusDetails, setShowStatusDetails] = useState(false);

  const [allowedLocations, setAllowedLocations] = useState<WorkLocationRow[]>([]);
const [matchedLocation, setMatchedLocation] = useState<WorkLocationRow | null>(null);

  const todayDate = useMemo(() => {
    const now = new Date();
    return now.toISOString().slice(0, 10);
  }, []);

  // ─── BLE SCANNING ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!BleManager) return;
    try {
      bleManagerRef.current = new BleManager();
      const manager = bleManagerRef.current;
      const scan = () => {
        manager.startDeviceScan(null, null, (error: any, device: any) => {
          if (error) return;
          if (device?.name === BLE_TARGET_NAME && device?.rssi >= BLE_RSSI_THRESHOLD) {
            setBleNearby(true);
          }
        });
        setTimeout(() => {
          manager.stopDeviceScan();
          setBleNearby(false);
        }, 8000);
      };
      scan();
      const interval = setInterval(scan, 30000);
      return () => {
        clearInterval(interval);
        manager.stopDeviceScan();
        manager.destroy();
      };
    } catch (_) {}
  }, []);

  // ─── HELPERS ─────────────────────────────────────────────────────────────────
  const formatTime = (value: string | null) => {
    if (!value) return "--";
    try {
      return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    } catch {
      return value;
    }
  };

  const minutesToHoursLabel = (minutes: number) => {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${h}h ${m}m`;
  };

  const formatMoney = (amount: number, currency = "TWD") => {
    try {
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency,
        maximumFractionDigits: 2,
      }).format(amount || 0);
    } catch {
      return `${currency} ${Number(amount || 0).toFixed(2)}`;
    }
  };

  const getMonthStart = () => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
  };

  const getMonthEnd = () => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
  };

  const timeToMinutes = (value: string | null | undefined) => {
    if (!value) return null;
    const safe = String(value).trim().slice(0, 5);
    const [h, m] = safe.split(":").map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
  };

  const nowMinutesOfDay = () => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  };

  const minutesToClockLabel = (minutes: number | null) => {
    if (minutes === null) return "--";
    const normalized = Math.max(0, minutes);
    const h = Math.floor(normalized / 60);
    const m = normalized % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  };

  const getShiftLabel = (schedule: WorkEmployeeScheduleRow | null) => {
    if (!schedule?.shift) return "No shift selected";
    return (
      schedule.shift.name ||
      schedule.shift.title ||
      `Shift ${schedule.shift.start_time || "--"} - ${schedule.shift.end_time || "--"}`
    );
  };

  const parseShiftDateTime = (workDate: string, timeValue?: string | null) => {
    if (!workDate || !timeValue) return null;
    const safeTime = String(timeValue).slice(0, 5);
    const iso = `${workDate}T${safeTime}:00`;
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return null;
    return date;
  };

  const getTodayBestSchedule = (schedules: WorkEmployeeScheduleRow[]) => {
    if (!schedules.length) return null;
    const nowMins = nowMinutesOfDay();
    const scored = schedules
      .filter((item) => item.shift?.is_active !== false)
      .map((item) => {
        const start = timeToMinutes(item.shift?.start_time);
        const end = timeToMinutes(item.shift?.end_time);
        let score = 999999;
        if (start !== null && end !== null) {
          if (nowMins >= start && nowMins <= end) score = 0;
          else if (nowMins < start) score = start - nowMins;
          else score = 5000 + (nowMins - end);
        }
        return { item, score };
      })
      .sort((a, b) => a.score - b.score);
    return scored[0]?.item ?? schedules[0] ?? null;
  };

  const getClockInRuleCheck = (schedule: WorkEmployeeScheduleRow | null): ClockRuleCheck => {
    if (!schedule?.shift?.start_time) {
      return {
        ok: false, tooEarly: false, late: false, onTime: false,
        earlyWindowMinutes: null, shiftStartMinutes: null, shiftEndMinutes: null,
        minutesEarly: 0, minutesLate: 0, allowedFromMinutes: null,
      };
    }
    const startMinutes = timeToMinutes(schedule.shift.start_time);
    const endMinutes = timeToMinutes(schedule.shift.end_time);
    if (startMinutes === null) {
      return {
        ok: false, tooEarly: false, late: false, onTime: false,
        earlyWindowMinutes: null, shiftStartMinutes: null, shiftEndMinutes: endMinutes,
        minutesEarly: 0, minutesLate: 0, allowedFromMinutes: null,
      };
    }
    const earlyAllowance = DEFAULT_EARLY_CLOCK_IN_MINUTES;
    const lateGrace = Number(paySettings?.late_grace_minutes ?? DEFAULT_LATE_GRACE_MINUTES);
    const allowedFrom = startMinutes - earlyAllowance;
    const nowMins = nowMinutesOfDay();
    const tooEarly = nowMins < allowedFrom;
    const rawLate = nowMins - startMinutes;
    const late = rawLate > lateGrace;
    const onTime = !tooEarly && !late;
    return {
      ok: !tooEarly,
      tooEarly,
      late,
      onTime,
      earlyWindowMinutes: earlyAllowance,
      shiftStartMinutes: startMinutes,
      shiftEndMinutes: endMinutes,
      minutesEarly: tooEarly ? allowedFrom - nowMins : 0,
      minutesLate: late ? rawLate : 0,
      allowedFromMinutes: allowedFrom,
    };
  };

  const getShiftStatusLabel = (
    schedule: WorkEmployeeScheduleRow | null,
    clockInAt?: string | null
  ) => {
    if (!schedule?.shift?.start_time || !schedule.work_date) return "No shift rule";
    const rule = getClockInRuleCheck(schedule);
    if (clockInAt) {
      const shiftStart = parseShiftDateTime(schedule.work_date, schedule.shift.start_time);
      if (!shiftStart) return "No shift rule";
      const targetTime = new Date(clockInAt);
      const diffMinutes = Math.floor((targetTime.getTime() - shiftStart.getTime()) / 60000);
      const grace = Number(paySettings?.late_grace_minutes ?? DEFAULT_LATE_GRACE_MINUTES);
      if (diffMinutes > grace) return `Late by ${diffMinutes} min`;
      if (diffMinutes >= 0) return "On time";
      return `Early by ${Math.abs(diffMinutes)} min`;
    }
    if (rule.tooEarly) return `Too early - from ${minutesToClockLabel(rule.allowedFromMinutes)}`;
    if (rule.late) return `Late by ${rule.minutesLate} min`;
    if (rule.onTime) return "Within allowed clock-in window";
    return "No shift rule";
  };

  const getClockOutRuleText = (
    schedule: WorkEmployeeScheduleRow | null,
    clockOutAt?: string | null
  ) => {
    if (!schedule?.shift?.end_time || !schedule.work_date) return "No shift end rule";
    const shiftEnd = parseShiftDateTime(schedule.work_date, schedule.shift.end_time);
    if (!shiftEnd) return "No shift end rule";
    const targetTime = clockOutAt ? new Date(clockOutAt) : new Date();
    const diffMinutes = Math.floor((shiftEnd.getTime() - targetTime.getTime()) / 60000);
    if (diffMinutes > 0) return `Clocked out ${diffMinutes} minutes early`;
    if (diffMinutes < 0) return `Clocked out ${Math.abs(diffMinutes)} minutes late`;
    return "Clocked out exactly at shift end";
  };

  // ─── Returns true if worker clocked out BEFORE shift end ─────────────────────
  const isClockOutEarly = (
    schedule: WorkEmployeeScheduleRow | null,
    clockOutAt: string
  ): boolean => {
    if (!schedule?.shift?.end_time || !schedule.work_date) return false;
    const shiftEnd = parseShiftDateTime(schedule.work_date, schedule.shift.end_time);
    if (!shiftEnd) return false;
    const clockOutTime = new Date(clockOutAt);
    const diffMinutes = Math.floor((shiftEnd.getTime() - clockOutTime.getTime()) / 60000);
    return diffMinutes > 0;
  };

  const getTodayState = () => {
    const openSession = todaySessions.find((s) => s.session_status === "open");
    if (openSession) return "Clocked In";
    if (todaySessions.length > 0) return "Clocked Out";
    return "Not Clocked In";
  };

  const getStateStyle = (state: string) => {
    if (state === "Clocked In") return { bg: "#dbeafe", color: "#1d4ed8" };
    if (state === "Clocked Out") return { bg: "#dcfce7", color: "#166534" };
    return { bg: "#fef3c7", color: "#92400e" };
  };

  const getDistanceMeters = (lat1: number, lng1: number, lat2: number, lng2: number) => {
    const toRad = (value: number) => (value * Math.PI) / 180;
    const R = 6371000;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  };

  const getImageUrl = (filePath: string | null) => {
    if (!filePath) return "";
    if (filePath.startsWith("http://") || filePath.startsWith("https://")) return filePath;
    const { data } = supabase.storage.from("work-clock-selfies").getPublicUrl(filePath);
    return data?.publicUrl || "";
  };

  const requestLocationAndPhoto = async () => {
    const locationPermission = await Location.requestForegroundPermissionsAsync();
    if (locationPermission.status !== "granted") throw new Error("Location permission was denied.");
    const cameraPermission = await ImagePicker.requestCameraPermissionsAsync();
    if (cameraPermission.status !== "granted") throw new Error("Camera permission was denied.");
   const gps = await requestCurrentGPS();
    const image = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      quality: 0.7,
      allowsEditing: false,
      cameraType: ImagePicker.CameraType.front,
    });
    if (image.canceled || !image.assets?.[0]?.uri) throw new Error("Selfie capture was cancelled.");
    return {
  latitude: gps.latitude,
  longitude: gps.longitude,
  selfieUri: image.assets[0].uri,
};
  };

  const calculateTodayEstimatedPay = (
    day: WorkAttendanceDayRow | null,
    setting: WorkPaySettingsRow | null
  ) => {
    if (!day || !setting) return 0;
    const totalMinutes = day.total_minutes || 0;
    const regularMinutes = Math.min(totalMinutes, 480);
    const overtimeMinutes = Math.max(totalMinutes - 480, 0);
    if (setting.pay_type === "hourly") {
      const regularPay = (regularMinutes / 60) * Number(setting.hourly_rate || 0);
      const overtimeRate =
        Number(setting.overtime_hourly_rate || 0) > 0
          ? Number(setting.overtime_hourly_rate)
          : Number(setting.hourly_rate || 0);
      return regularPay + (overtimeMinutes / 60) * overtimeRate;
    }
    if (setting.pay_type === "daily") {
      const basePay = totalMinutes > 0 ? Number(setting.daily_rate || 0) : 0;
      const overtimeRate = Number(setting.overtime_hourly_rate || 0);
      return basePay + (overtimeRate > 0 ? (overtimeMinutes / 60) * overtimeRate : 0);
    }
    if (setting.pay_type === "monthly") {
      const overtimeRate = Number(setting.overtime_hourly_rate || 0);
      return overtimeRate > 0 ? (overtimeMinutes / 60) * overtimeRate : 0;
    }
    return 0;
  };

  const calculateLiveTodayPay = (
    day: WorkAttendanceDayRow | null,
    sessions: WorkAttendanceSessionRow[],
    setting: WorkPaySettingsRow | null,
    nowMs: number
  ) => {
    if (!setting) return 0;
    const closedMinutes = Number(day?.total_minutes || 0);
    const openSession = sessions.find((s) => s.session_status === "open");
    let liveOpenMinutes = 0;
    if (openSession?.clock_in_at) {
      const startMs = new Date(openSession.clock_in_at).getTime();
      if (!Number.isNaN(startMs) && nowMs > startMs)
        liveOpenMinutes = Math.floor((nowMs - startMs) / 60000);
    }
    const totalMinutes = closedMinutes + liveOpenMinutes;
    const regularMinutes = Math.min(totalMinutes, 480);
    const overtimeMinutes = Math.max(totalMinutes - 480, 0);
    if (setting.pay_type === "hourly") {
      const regularPay = (regularMinutes / 60) * Number(setting.hourly_rate || 0);
      const overtimeRate =
        Number(setting.overtime_hourly_rate || 0) > 0
          ? Number(setting.overtime_hourly_rate)
          : Number(setting.hourly_rate || 0);
      return regularPay + (overtimeMinutes / 60) * overtimeRate;
    }
    if (setting.pay_type === "daily") {
      const basePay = totalMinutes > 0 ? Number(setting.daily_rate || 0) : 0;
      const overtimeRate = Number(setting.overtime_hourly_rate || 0);
      return basePay + (overtimeRate > 0 ? (overtimeMinutes / 60) * overtimeRate : 0);
    }
    if (setting.pay_type === "monthly") {
      const overtimeRate = Number(setting.overtime_hourly_rate || 0);
      return overtimeRate > 0 ? (overtimeMinutes / 60) * overtimeRate : 0;
    }
    return 0;
  };

  const uploadSelfie = async (uri: string, folder: "clock-in" | "clock-out") => {
    if (!currentUserId || !companyMember?.company_id)
      throw new Error("Missing user or company data.");
    const filePath = `${companyMember.company_id}/${currentUserId}/${folder}/${Date.now()}.jpg`;
    const response = await fetch(uri);
    const arrayBuffer = await response.arrayBuffer();
    const { error: uploadError } = await supabase.storage
      .from("work-clock-selfies")
      .upload(filePath, arrayBuffer, { contentType: "image/jpeg", upsert: false });
    if (uploadError) throw new Error(uploadError.message);
    return { filePath };
  };

  const loadData = async () => {
    try {
      setErrorText("");
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false); setRefreshing(false); return;
      }
      const uid = authData.user?.id;
      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false); setRefreshing(false); return;
      }
      setCurrentUserId(uid);

      const { data: profileRow } = await supabase
        .from("profiles").select("id, full_name").eq("id", uid).limit(1).maybeSingle();
      setProfile(profileRow ?? null);

      const { data: memberRow, error: memberError } = await supabase
  .from("company_members")
  .select("id, company_id, user_id, role, member_status")
  .eq("user_id", uid)
  .eq("member_status", "active")
  .order("created_at", { ascending: false })
  .limit(1)
  .maybeSingle();
      if (memberError) {
        setErrorText(`Company membership error: ${memberError.message}`);
        setLoading(false); setRefreshing(false); return;
      }
      if (!memberRow) {
        setErrorText("No company membership found for this user.");
        setLoading(false); setRefreshing(false); return;
      }
      setCompanyMember(memberRow);

        const { data: assignmentRows, error: assignmentError } = await supabase
  .from("work_clock_location_assignments")
  .select("*")
  .eq("company_id", memberRow.company_id)
  .eq("is_active", true);

if (assignmentError) {
  setErrorText(`Location assignment error: ${assignmentError.message}`);
  setAllowedLocations([]);
} else {
  const myAssignments = ((assignmentRows || []) as any[]).filter((row) => {
    return (
      row.company_member_id === memberRow.id ||
      row.member_user_id === uid ||
      row.user_id === uid
    );
  });

  const locationIds = [
    ...new Set(
      myAssignments
        .map((row) => row.location_id || row.clock_location_id)
        .filter(Boolean)
    ),
  ];

  if (locationIds.length === 0) {
    setAllowedLocations([]);
  } else {
    const { data: clockLocationRows, error: clockLocationError } = await supabase
      .from("work_clock_locations")
      .select("*")
      .in("id", locationIds)
      .eq("company_id", memberRow.company_id)
      .eq("is_active", true);

    if (clockLocationError) {
      setErrorText(`Location error: ${clockLocationError.message}`);
      setAllowedLocations([]);
    } else {
      const normalizedLocations: WorkLocationRow[] = ((clockLocationRows || []) as any[]).map(
        (row) => ({
          id: row.id,
          company_id: row.company_id,
          name: row.name || row.location_name || row.title || "Clock location",
          address: row.address || row.location_address || null,
          latitude: Number(row.latitude || row.lat || 0),
          longitude: Number(row.longitude || row.lng || 0),
          radius_meters: Number(row.radius_meters || row.radius_meter || row.radius || 250),
          location_type: row.location_type || row.type || "location",
          is_active: row.is_active !== false,
        })
      );

      setAllowedLocations(normalizedLocations);
    }
  }
}

      const { data: scheduleRows, error: scheduleError } = await supabase
        .from("work_employee_schedules")
        .select(`
          id, company_id, user_id, shift_id, work_date, created_at, updated_at,
          shift:work_shifts (
            id, company_id, department_id, worker_user_id, shift_date,
            title, notes, pdf_url, created_by, created_at, updated_at,
            name, start_time, end_time, break_minutes, is_active
          )
        `)
        .eq("company_id", memberRow.company_id)
        .eq("user_id", uid)
        .eq("work_date", todayDate)
        .order("created_at", { ascending: true });

      if (scheduleError) {
        setErrorText(`Schedule error: ${scheduleError.message}`);
        setLoading(false); setRefreshing(false); return;
      }

      const rawSchedules = (scheduleRows ?? []) as any[];
      const safeSchedules: WorkEmployeeScheduleRow[] = rawSchedules.map((row) => {
        const rawShift = Array.isArray(row.shift) ? row.shift[0] ?? null : row.shift ?? null;
        return {
          id: row.id,
          company_id: row.company_id,
          user_id: row.user_id,
          shift_id: row.shift_id,
          work_date: row.work_date,
          created_at: row.created_at ?? null,
          updated_at: row.updated_at ?? null,
          shift: rawShift
            ? {
                id: rawShift.id,
                company_id: rawShift.company_id,
                department_id: rawShift.department_id ?? null,
                worker_user_id: rawShift.worker_user_id ?? null,
                shift_date: rawShift.shift_date ?? null,
                notes: rawShift.notes ?? null,
                pdf_url: rawShift.pdf_url ?? null,
                created_by: rawShift.created_by ?? null,
                created_at: rawShift.created_at ?? null,
                updated_at: rawShift.updated_at ?? null,
                name: rawShift.name ?? null,
                start_time: rawShift.start_time ?? null,
                end_time: rawShift.end_time ?? null,
                break_minutes: rawShift.break_minutes ?? null,
                is_active: rawShift.is_active ?? null,
              }
            : null,
        };
      });

      setTodaySchedules(safeSchedules);
      setSelectedSchedule(getTodayBestSchedule(safeSchedules));

      const { data: todayDayRow, error: todayDayError } = await supabase
        .from("work_attendance_days")
        .select("id, user_id, company_id, work_date, total_sessions, total_minutes, first_clock_in_at, last_clock_out_at, day_status, review_status, notes")
        .eq("user_id", uid).eq("company_id", memberRow.company_id).eq("work_date", todayDate)
        .limit(1).maybeSingle();
      if (todayDayError) {
        setErrorText(`Today day error: ${todayDayError.message}`);
        setLoading(false); setRefreshing(false); return;
      }
      setTodayDay(todayDayRow ?? null);

      const { data: todaySessionRows, error: todaySessionsError } = await supabase
        .from("work_attendance_sessions")
        .select("id, day_id, user_id, company_id, work_date, shift_id, session_number, clock_in_at, clock_out_at, session_status, review_status, clock_in_selfie_url, clock_out_selfie_url, clock_in_lat, clock_in_lng, clock_out_lat, clock_out_lng, clock_in_distance_m, clock_out_distance_m, notes")
        .eq("user_id", uid).eq("company_id", memberRow.company_id).eq("work_date", todayDate)
        .order("session_number", { ascending: true });
      if (todaySessionsError) {
        setErrorText(`Today sessions error: ${todaySessionsError.message}`);
        setLoading(false); setRefreshing(false); return;
      }
      const safeSessions = (todaySessionRows ?? []) as WorkAttendanceSessionRow[];
      setTodaySessions(safeSessions);

      const nowIso = new Date().toISOString();
      const { data: oldOpenSessions } = await supabase
        .from("work_attendance_sessions")
        .select("id, day_id, work_date, session_number, notes")
        .eq("user_id", uid).eq("company_id", memberRow.company_id).eq("session_status", "open");
      if (oldOpenSessions && oldOpenSessions.length > 0) {
        for (const session of oldOpenSessions) {
          if (session.work_date !== todayDate) {
            await supabase.from("work_attendance_sessions").update({
              session_status: "closed",
              clock_out_at: nowIso,
              notes: (session.notes || "") + " • AUTO CLOCK-OUT (missed previous day)",
              updated_at: nowIso,
            }).eq("id", session.id);
            if (session.day_id)
              await supabase.rpc("recalculate_work_attendance_day", { p_day_id: session.day_id });
          }
        }
      }

      const latestSessionForPreview =
        safeSessions.find((s) => s.session_status === "open") ||
        [...safeSessions].sort((a, b) => b.session_number - a.session_number)[0];
      setClockInImageUrl(getImageUrl(latestSessionForPreview?.clock_in_selfie_url || null));
      setClockOutImageUrl(getImageUrl(latestSessionForPreview?.clock_out_selfie_url || null));

      const { data: paySettingsRow, error: paySettingsError } = await supabase
        .from("work_pay_settings")
        .select("id, company_id, user_id, pay_type, hourly_rate, daily_rate, monthly_salary, currency, overtime_hourly_rate, late_grace_minutes, auto_pay_from_attendance, is_active, notes")
        .eq("company_id", memberRow.company_id).eq("user_id", uid).eq("is_active", true)
        .limit(1).maybeSingle();
      if (paySettingsError) {
        setErrorText(`Pay settings error: ${paySettingsError.message}`);
        setLoading(false); setRefreshing(false); return;
      }
      setPaySettings(paySettingsRow ?? null);

      const monthStart = getMonthStart();
      const monthEnd = getMonthEnd();

      const { data: payrollRow, error: payrollError } = await supabase
        .from("work_payroll_periods")
        .select("id, company_id, user_id, period_start, period_end, currency, pay_type, regular_minutes, overtime_minutes, working_days, paid_days, unpaid_days, gross_pay, overtime_pay, bonus_pay, deduction_pay, net_pay, payroll_status, notes")
        .eq("company_id", memberRow.company_id).eq("user_id", uid)
        .eq("period_start", monthStart).eq("period_end", monthEnd)
        .limit(1).maybeSingle();
      if (payrollError) {
        setErrorText(`Payroll error: ${payrollError.message}`);
        setLoading(false); setRefreshing(false); return;
      }
      setCurrentPayroll(payrollRow ?? null);

      if (payrollRow) {
        setMonthEstimatedPay(Number(payrollRow.net_pay || 0));
      } else if (paySettingsRow?.pay_type === "monthly") {
        setMonthEstimatedPay(Number(paySettingsRow.monthly_salary || 0));
      } else {
        const { data: monthDays } = await supabase
          .from("work_attendance_days")
          .select("id, user_id, company_id, work_date, total_sessions, total_minutes, first_clock_in_at, last_clock_out_at, day_status, review_status, notes")
          .eq("company_id", memberRow.company_id).eq("user_id", uid)
          .gte("work_date", monthStart).lte("work_date", monthEnd);
        const estimatedMonth = (monthDays ?? []).reduce(
          (sum, dayRow) => sum + calculateTodayEstimatedPay(dayRow as WorkAttendanceDayRow, paySettingsRow ?? null),
          0
        );
        setMonthEstimatedPay(estimatedMonth);
      }

      const { data: recentDayRows, error: recentDaysError } = await supabase
        .from("work_attendance_days")
        .select("id, user_id, company_id, work_date, total_sessions, total_minutes, first_clock_in_at, last_clock_out_at, day_status, review_status, notes")
        .eq("user_id", uid).eq("company_id", memberRow.company_id)
        .order("work_date", { ascending: false }).limit(14);
      if (recentDaysError) {
        setErrorText(`Recent days error: ${recentDaysError.message}`);
        setLoading(false); setRefreshing(false); return;
      }
      setRecentDays((recentDayRows ?? []) as WorkAttendanceDayRow[]);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Something went wrong.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  useEffect(() => {
    setLiveTodayPay(calculateLiveTodayPay(todayDay, todaySessions, paySettings, liveNow));
  }, [todayDay, todaySessions, paySettings, liveNow]);

  useEffect(() => {
    const hasOpenSession = todaySessions.some((s) => s.session_status === "open");
    if (!hasOpenSession) return;
    const timer = setInterval(() => setLiveNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [todaySessions]);

  const ensureDayRow = async () => {
    if (!companyMember || !currentUserId) throw new Error("Missing company or user data.");
    const { data: existingDay } = await supabase
      .from("work_attendance_days")
      .select("id, user_id, company_id, work_date, total_sessions, total_minutes, first_clock_in_at, last_clock_out_at, day_status, review_status, notes")
      .eq("user_id", currentUserId).eq("company_id", companyMember.company_id)
      .eq("work_date", todayDate).limit(1).maybeSingle();
    if (existingDay) return existingDay;
    const { data: insertedDay, error } = await supabase
      .from("work_attendance_days")
      .insert({
        user_id: currentUserId,
        company_id: companyMember.company_id,
        work_date: todayDate,
        total_sessions: 0,
        total_minutes: 0,
        day_status: "not_started",
        review_status: "pending",
      })
      .select("id, user_id, company_id, work_date, total_sessions, total_minutes, first_clock_in_at, last_clock_out_at, day_status, review_status, notes")
      .single();
    if (error || !insertedDay) throw new Error(error?.message || "Could not create attendance day.");
    return insertedDay;
  };

  // ─── HANDLE CLOCK IN ─────────────────────────────────────────────────────────
  // On time  → review_status = "approved"  (auto-approved, no manager review)
  // Late     → review_status = "pending"   (flagged for manager review)
  const handleClockIn = async () => {
    if (!companyMember || !currentUserId) {
      Alert.alert("Missing data", "User or company information is missing.");
      return;
    }

    const existingOpen = todaySessions.find((s) => s.session_status === "open");
    if (existingOpen) {
      await supabase.from("work_attendance_sessions").update({
        session_status: "closed",
        clock_out_at: new Date().toISOString(),
        review_status: "pending",
        notes: (existingOpen.notes || "") + " • AUTO CLOSED BEFORE NEW CLOCK-IN",
        updated_at: new Date().toISOString(),
      }).eq("id", existingOpen.id);
    }

    await loadData();

    if (!selectedSchedule?.shift) {
      Alert.alert("No shift assigned", "You do not have a valid shift assigned for today yet.");
      return;
    }

    const clockRule = getClockInRuleCheck(selectedSchedule);

    if (!clockRule.ok && clockRule.tooEarly) {
      Alert.alert(
        "Too early",
        `Your shift is ${getShiftLabel(selectedSchedule)}. You can clock in from ${minutesToClockLabel(clockRule.allowedFromMinutes)}.`
      );
      return;
    }

    try {
      setClockingIn(true);
      const proof = await requestLocationAndPhoto();
      if (allowedLocations.length === 0) {
  setClockingIn(false);
  Alert.alert(
    "No clock location",
    "You have not been assigned a clock-in location yet."
  );
  return;
}

let bestMatch: { location: WorkLocationRow; distance: number } | null = null;

for (const location of allowedLocations) {
  const check = checkInsideWorkLocation({
    current: {
      latitude: proof.latitude,
      longitude: proof.longitude,
    },
    target: {
      latitude: Number(location.latitude),
      longitude: Number(location.longitude),
    },
    radiusMeters: Number(location.radius_meters || 250),
  });

  if (!bestMatch || check.distanceMeters < bestMatch.distance) {
    bestMatch = {
      location,
      distance: check.distanceMeters,
    };
  }

  if (check.inside) {
    bestMatch = {
      location,
      distance: check.distanceMeters,
    };
    break;
  }
}

if (!bestMatch || bestMatch.distance > Number(bestMatch.location.radius_meters || 250)) {
  setClockingIn(false);
  Alert.alert(
    "Outside work area",
    `You are ${bestMatch?.distance || 0}m away from ${bestMatch?.location.name || "your assigned location"}. Allowed: ${
      bestMatch?.location.radius_meters || 250
    }m.`
  );
  return;
}

setMatchedLocation(bestMatch.location);
const distance = bestMatch.distance;

      const dayRow = await ensureDayRow();
      const uploaded = await uploadSelfie(proof.selfieUri, "clock-in");
      const nextSessionNumber = todaySessions.length + 1;

      const clockNoteParts = [
        `Shift: ${getShiftLabel(selectedSchedule)}`,
        `Clocked in at ${bestMatch.location.name} within ${distance}m`,
        `Shift start: ${selectedSchedule.shift?.start_time || "--"}`,
      ];
      if (clockRule.late) clockNoteParts.push(`Late by ${clockRule.minutesLate} minutes`);
      else if (clockRule.onTime) clockNoteParts.push("On time");
      else clockNoteParts.push("Within allowed window");

      // AUTO-APPROVAL: on time = approved, late = pending
      const clockInReviewStatus = clockRule.onTime ? "approved" : "pending";

      const { error } = await supabase.from("work_attendance_sessions").insert({
        day_id: dayRow.id,
        user_id: currentUserId,
        company_id: companyMember.company_id,
        work_date: todayDate,
        shift_id: selectedSchedule.shift_id,
        session_number: nextSessionNumber,
        clock_in_at: new Date().toISOString(),
        session_status: "open",
        review_status: clockInReviewStatus,
        clock_in_selfie_url: uploaded.filePath,
        clock_in_lat: proof.latitude,
        clock_in_lng: proof.longitude,
        clock_in_distance_m: distance,
        notes: clockNoteParts.join(" • "),
      });

      if (error) { setClockingIn(false); Alert.alert("Clock in failed", error.message); return; }

      await supabase.rpc("recalculate_work_attendance_day", { p_day_id: dayRow.id });
      setClockingIn(false);
      await loadData();

      if (clockInReviewStatus === "approved") {
        Alert.alert("Clocked In", `Session ${nextSessionNumber} approved automatically. You were on time.`);
      } else {
        Alert.alert("Clocked In", `Session ${nextSessionNumber} recorded. Late clock-in flagged for manager review.`);
      }
    } catch (err: any) {
      setClockingIn(false);
      Alert.alert("Clock In Error", err?.message ?? "Could not clock in.");
    }
  };

  // ─── HANDLE CLOCK OUT ────────────────────────────────────────────────────────
  // On time or late out  → review_status = "approved"
  // Early clock-out      → review_status = "pending"
  // Clock-in was late    → keep "pending" regardless
  const handleClockOut = async () => {
    if (!companyMember || !currentUserId) {
      Alert.alert("Missing data", "User or company information is missing.");
      return;
    }
    const openSession = todaySessions.find((s) => s.session_status === "open");
    if (!openSession) {
      Alert.alert("No open session", "There is no active session to clock out.");
      return;
    }

    try {
      setClockingOut(true);
      const proof = await requestLocationAndPhoto();
      if (allowedLocations.length === 0) {
  setClockingOut(false);

  Alert.alert(
    "No clock location",
    "You have not been assigned a clock-out location yet."
  );

  return;
}

let bestMatch: { location: WorkLocationRow; distance: number } | null = null;

for (const location of allowedLocations) {
  const check = checkInsideWorkLocation({
    current: {
      latitude: proof.latitude,
      longitude: proof.longitude,
    },
    target: {
      latitude: Number(location.latitude),
      longitude: Number(location.longitude),
    },
    radiusMeters: Number(location.radius_meters || 250),
  });

  if (!bestMatch || check.distanceMeters < bestMatch.distance) {
    bestMatch = {
      location,
      distance: check.distanceMeters,
    };
  }

  if (check.inside) {
    bestMatch = {
      location,
      distance: check.distanceMeters,
    };
    break;
  }
}

if (
  !bestMatch ||
  bestMatch.distance >
    Number(bestMatch.location.radius_meters || 250)
) {
  setClockingOut(false);

  Alert.alert(
    "Outside work area",
    `You are ${bestMatch?.distance || 0}m away from ${
      bestMatch?.location.name || "your assigned location"
    }. Allowed: ${
      bestMatch?.location.radius_meters || 250
    }m.`
  );

  return;
}

setMatchedLocation(bestMatch.location);

const distance = bestMatch.distance;

      const uploaded = await uploadSelfie(proof.selfieUri, "clock-out");
      const clockOutTime = new Date().toISOString();
      const existingNotes = openSession.notes ? `${openSession.notes} • ` : "";
      const clockOutNotes = `${existingNotes}${getClockOutRuleText(selectedSchedule, clockOutTime)}`;

      // AUTO-APPROVAL logic
      const clockedOutEarly = isClockOutEarly(selectedSchedule, clockOutTime);
      const clockInWasLate = openSession.review_status === "pending";
      const clockOutReviewStatus = clockInWasLate || clockedOutEarly ? "pending" : "approved";

      const { error } = await supabase
        .from("work_attendance_sessions")
        .update({
          shift_id: openSession.shift_id || selectedSchedule?.shift_id || null,
          clock_out_at: clockOutTime,
          session_status: "closed",
          review_status: clockOutReviewStatus,
          clock_out_selfie_url: uploaded.filePath,
          clock_out_lat: proof.latitude,
          clock_out_lng: proof.longitude,
          clock_out_distance_m: distance,
          notes: clockOutNotes,
          updated_at: new Date().toISOString(),
        })
        .eq("id", openSession.id);

      if (error) { setClockingOut(false); Alert.alert("Clock out failed", error.message); return; }

      if (openSession.day_id)
        await supabase.rpc("recalculate_work_attendance_day", { p_day_id: openSession.day_id });

      setClockingOut(false);
      await loadData();

      if (clockOutReviewStatus === "approved") {
        Alert.alert("Clocked Out", `Session ${openSession.session_number} approved automatically.`);
      } else {
        const reason =
          clockInWasLate && clockedOutEarly
            ? "Late clock-in and early clock-out flagged for manager review."
            : clockInWasLate
            ? "Late clock-in flagged for manager review."
            : "Early clock-out flagged for manager review.";
        Alert.alert("Clocked Out", `Session ${openSession.session_number} recorded. ${reason}`);
      }
    } catch (err: any) {
      setClockingOut(false);
      Alert.alert("Clock Out Error", err?.message ?? "Could not clock out.");
    }
  };

  const todayState = getTodayState();
  const stateStyle = getStateStyle(todayState);
  const latestSession =
    todaySessions.find((s) => s.session_status === "open") ||
    [...todaySessions].sort((a, b) => b.session_number - a.session_number)[0];
  const hasOpenSession = todaySessions.some((s) => s.session_status === "open");
  const selectedClockRule = getClockInRuleCheck(selectedSchedule);

  const clockInActive =
    !clockingIn && !clockingOut && !hasOpenSession &&
    !!selectedSchedule?.shift && !selectedClockRule.tooEarly;

  const clockOutActive = !clockingIn && !clockingOut && hasOpenSession;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); loadData(); }}
          />
        }
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 28 }}
        showsVerticalScrollIndicator={false}
      >
        {/* ── HEADER ── */}
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 14 }}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company/me");
            }}
            style={{
              width: 36, height: 36, borderRadius: 10, backgroundColor: "#fff",
              borderWidth: 1, borderColor: "#e5e7eb", alignItems: "center", justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 16, fontWeight: "900", color: "#111827", transform: [{ rotate: "180deg" }], lineHeight: 18 }}>
              {">"}
            </Text>
          </Pressable>

          <View style={{ flex: 1, alignItems: "center" }}>
            <Text style={{ fontSize: 20, fontWeight: "900", color: "#0f172a", letterSpacing: 0.3 }}>
              My Clock
            </Text>
          </View>

          <View
            style={{
              width: 36, height: 36, borderRadius: 10,
              backgroundColor: bleNearby ? "#dcfce7" : "#f3f4f6",
              borderWidth: 1, borderColor: bleNearby ? "#86efac" : "#e5e7eb",
              alignItems: "center", justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 9, fontWeight: "900", color: bleNearby ? "#166534" : "#9ca3af", textAlign: "center" }}>
              BLE
            </Text>
          </View>
        </View>

        {loading ? (
          <View style={{ paddingTop: 60, alignItems: "center" }}>
            <ActivityIndicator size="large" />
            <Text style={{ marginTop: 10, color: "#6b7280", fontSize: 13 }}>Loading clock...</Text>
          </View>
        ) : (
          <>
            {/* ── TODAY STATUS CARD ── */}
            <View
              style={{
                backgroundColor: "rgba(255,255,255,0.75)",
                borderRadius: 18, paddingHorizontal: 14, paddingVertical: 11,
                marginBottom: 12, borderWidth: 1, borderColor: "#e5e7eb",
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: "900", color: "#0f172a" }} numberOfLines={1}>
                    {profile?.full_name || "Employee"}
                  </Text>
                  <Text style={{ fontSize: 11, color: "#6b7280", marginTop: 1 }}>{todayDate}</Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <InfoPill text={todayState} bg={stateStyle.bg} color={stateStyle.color} />
                  <Pressable
                    onPress={() => setShowStatusDetails((v) => !v)}
                    style={{
                      paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8,
                      backgroundColor: "#f3f4f6", borderWidth: 1, borderColor: "#e5e7eb",
                    }}
                  >
                    <Text style={{ fontSize: 14, fontWeight: "900", color: "#6b7280", letterSpacing: 2 }}>
                      {showStatusDetails ? "x" : "..."}
                    </Text>
                  </Pressable>
                </View>
              </View>
              {showStatusDetails && (
                <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#f3f4f6", gap: 4 }}>
                  <Text style={{ fontSize: 12, color: "#374151" }}>Role: {companyMember?.role || "Unknown"}</Text>
                  <Text style={{ fontSize: 12, color: "#374151" }}>
  Location: {matchedLocation?.name || allowedLocations[0]?.name || "Not assigned"}
</Text>
                </View>
              )}
            </View>

            {/* ── TODAY'S SHIFT RULE ── */}
            <CollapsibleSection title="Today's Shift Rule" defaultOpen={false}>
              {!selectedSchedule?.shift ? (
                <Text style={{ color: "#6b7280", fontSize: 14 }}>No shift assigned for today.</Text>
              ) : (
                <>
                  <Text style={{ color: "#374151", lineHeight: 22, fontSize: 13 }}>Shift: {getShiftLabel(selectedSchedule)}</Text>
                  <Text style={{ color: "#374151", lineHeight: 22, fontSize: 13 }}>Start: {selectedSchedule.shift.start_time || "--"}</Text>
                  <Text style={{ color: "#374151", lineHeight: 22, fontSize: 13 }}>End: {selectedSchedule.shift.end_time || "--"}</Text>
                  <Text style={{ color: "#374151", lineHeight: 22, fontSize: 13 }}>Break: {selectedSchedule.shift.break_minutes ?? 0} min</Text>
                  <Text style={{ color: "#374151", lineHeight: 22, fontSize: 13 }}>Clock-in opens: {minutesToClockLabel(selectedClockRule.allowedFromMinutes)}</Text>
                  <Text style={{ color: "#374151", lineHeight: 22, fontSize: 13, marginTop: 4 }}>
                    Status: {getShiftStatusLabel(selectedSchedule, latestSession?.clock_in_at)}
                  </Text>
                  {hasOpenSession ? (
                    <Text style={{ color: "#166534", lineHeight: 22, marginTop: 4, fontWeight: "800", fontSize: 13 }}>
                      Successfully Clocked In
                    </Text>
                  ) : (
                    <>
                      {selectedClockRule.tooEarly ? (
                        <Text style={{ color: "#b45309", lineHeight: 22, marginTop: 4, fontWeight: "800", fontSize: 13 }}>
                          Too early. Wait {selectedClockRule.minutesEarly} min.
                        </Text>
                      ) : selectedClockRule.late ? (
                        <Text style={{ color: "#b91c1c", lineHeight: 22, marginTop: 4, fontWeight: "800", fontSize: 13 }}>
                          Late by {selectedClockRule.minutesLate} min.
                        </Text>
                      ) : (
                        <Text style={{ color: "#166534", lineHeight: 22, marginTop: 4, fontWeight: "800", fontSize: 13 }}>
                          Clock-in allowed now.
                        </Text>
                      )}
                    </>
                  )}
                </>
              )}
            </CollapsibleSection>

            {/* ── COMPACT STAT GRID ── */}
            <View style={{ flexDirection: "row", gap: 7, marginBottom: 7 }}>
              <CompactStat label="First In" value={formatTime(todayDay?.first_clock_in_at || null)} />
              <CompactStat label="Last Out" value={formatTime(todayDay?.last_clock_out_at || null)} />
              <CompactStat label="Sessions" value={String(todayDay?.total_sessions || 0)} />
            </View>
            <View style={{ flexDirection: "row", gap: 7, marginBottom: 7 }}>
              <CompactStat label="Total Time" value={minutesToHoursLabel(todayDay?.total_minutes || 0)} />
              <CompactStat
  label="Radius"
  value={
    matchedLocation?.radius_meters
      ? `${matchedLocation.radius_meters}m`
      : allowedLocations[0]?.radius_meters
      ? `${allowedLocations[0].radius_meters}m`
      : "--"
  }
/>
              <CompactStat label="Review" value={todayDay?.review_status || "pending"} />
            </View>
            <View style={{ flexDirection: "row", gap: 7, marginBottom: 12 }}>
              <CompactStat label="Pay Type" value={paySettings?.pay_type || "--"} subValue={paySettings?.currency || "TWD"} />
              <CompactStat label="Today Pay" value={formatMoney(liveTodayPay, paySettings?.currency || "TWD")} subValue={hasOpenSession ? "Live" : "Final"} />
              <CompactStat label="Month Est." value={formatMoney(monthEstimatedPay, paySettings?.currency || "TWD")} />
            </View>

            {/* ── CLOCK ACTIONS ── */}
            <View
              style={{
                backgroundColor: "#ffffff", borderRadius: 20, padding: 14,
                borderWidth: 1, borderColor: "#e5e7eb", marginBottom: 12,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "900", color: "#0f172a", marginBottom: 12 }}>
                Clock Actions
                {bleNearby && (
                  <Text style={{ fontSize: 11, fontWeight: "700", color: "#16a34a" }}>  BLE Active</Text>
                )}
              </Text>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Pressable
                  onPress={handleClockIn}
                  disabled={!clockInActive}
                  style={{
                    flex: 1,
                    backgroundColor: clockInActive ? "#16a34a" : "#d1fae5",
                    borderRadius: 16, paddingVertical: 16, alignItems: "center",
                    opacity: clockInActive ? 1 : 0.45,
                  }}
                >
                  {clockingIn ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={{ color: clockInActive ? "#fff" : "#6b7280", fontWeight: "900", fontSize: 15 }}>
                      Clock In
                    </Text>
                  )}
                </Pressable>

                <Pressable
                  onPress={handleClockOut}
                  disabled={!clockOutActive}
                  style={{
                    flex: 1,
                    backgroundColor: clockOutActive ? "#ef4444" : "#fee2e2",
                    borderRadius: 16, paddingVertical: 16, alignItems: "center",
                    opacity: clockOutActive ? 1 : 0.45,
                  }}
                >
                  {clockingOut ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={{ color: clockOutActive ? "#fff" : "#9ca3af", fontWeight: "900", fontSize: 15 }}>
                      Clock Out
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>

            {/* ── LATEST SESSION ── */}
            {!!latestSession && (
              <CollapsibleSection
                title={`Last Session #${latestSession.session_number}`}
                useDots={true}
                defaultOpen={false}
              >
                <Text style={{ color: "#374151", lineHeight: 22, fontSize: 13 }}>
                  Shift: {selectedSchedule?.shift?.name || selectedSchedule?.shift?.title || "No linked shift"}
                </Text>
                <Text style={{ color: "#374151", lineHeight: 22, fontSize: 13 }}>Clock In: {formatTime(latestSession.clock_in_at)}</Text>
                <Text style={{ color: "#374151", lineHeight: 22, fontSize: 13 }}>Clock Out: {formatTime(latestSession.clock_out_at)}</Text>
                <Text style={{ color: "#374151", lineHeight: 22, fontSize: 13 }}>Status: {latestSession.session_status}</Text>
                <Text style={{ color: "#374151", lineHeight: 22, fontSize: 13 }}>Review: {latestSession.review_status}</Text>
                <Text style={{ color: "#374151", lineHeight: 22, fontSize: 13 }}>In Distance: {latestSession.clock_in_distance_m ?? "--"}m</Text>
                <Text style={{ color: "#374151", lineHeight: 22, fontSize: 13 }}>Out Distance: {latestSession.clock_out_distance_m ?? "--"}m</Text>
                {!!clockInImageUrl && (
                  <View style={{ marginTop: 10 }}>
                    <Text style={{ fontWeight: "800", color: "#111827", marginBottom: 6, fontSize: 12 }}>Clock In Selfie</Text>
                    <Image source={{ uri: clockInImageUrl }} style={{ width: "100%", height: 200, borderRadius: 14, backgroundColor: "#e5e7eb" }} resizeMode="cover" />
                  </View>
                )}
                {!!clockOutImageUrl && (
                  <View style={{ marginTop: 10 }}>
                    <Text style={{ fontWeight: "800", color: "#111827", marginBottom: 6, fontSize: 12 }}>Clock Out Selfie</Text>
                    <Image source={{ uri: clockOutImageUrl }} style={{ width: "100%", height: 200, borderRadius: 14, backgroundColor: "#e5e7eb" }} resizeMode="cover" />
                  </View>
                )}
              </CollapsibleSection>
            )}

            {/* ── TODAY'S SESSIONS ── */}
            <CollapsibleSection
              title={`Today's Sessions (${todaySessions.length})`}
              useDots={true}
              defaultOpen={false}
            >
              {todaySessions.length === 0 ? (
                <Text style={{ color: "#6b7280", fontSize: 13 }}>No sessions for today yet.</Text>
              ) : (
                todaySessions.map((session, index) => (
                  <View
                    key={session.id}
                    style={{
                      paddingVertical: 10,
                      borderBottomWidth: index === todaySessions.length - 1 ? 0 : 1,
                      borderBottomColor: "#f3f4f6",
                    }}
                  >
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                      <Text style={{ fontSize: 13, fontWeight: "800", color: "#111827" }}>
                        Session #{session.session_number}
                      </Text>
                      <InfoPill
                        text={session.review_status}
                        bg={session.review_status === "approved" ? "#dcfce7" : "#fef3c7"}
                        color={session.review_status === "approved" ? "#166534" : "#92400e"}
                      />
                    </View>
                    <Text style={{ color: "#374151", lineHeight: 20, fontSize: 12 }}>In: {formatTime(session.clock_in_at)}</Text>
                    <Text style={{ color: "#374151", lineHeight: 20, fontSize: 12 }}>Out: {formatTime(session.clock_out_at)}</Text>
                    <Text style={{ color: "#374151", lineHeight: 20, fontSize: 12 }}>In Distance: {session.clock_in_distance_m ?? "--"}m</Text>
                    <Text style={{ color: "#374151", lineHeight: 20, fontSize: 12 }}>Out Distance: {session.clock_out_distance_m ?? "--"}m</Text>
                    <Text style={{ color: "#374151", lineHeight: 20, fontSize: 12 }}>Notes: {session.notes || "None"}</Text>
                  </View>
                ))
              )}
            </CollapsibleSection>

            {/* ── RECENT ATTENDANCE DAYS ── */}
            <CollapsibleSection
              title={`Recent Attendance (${recentDays.length} days)`}
              defaultOpen={false}
            >
              {recentDays.length === 0 ? (
                <Text style={{ color: "#6b7280", fontSize: 13 }}>No attendance history yet.</Text>
              ) : (
                recentDays.map((day, index) => (
                  <View
                    key={day.id}
                    style={{
                      paddingVertical: 10,
                      borderBottomWidth: index === recentDays.length - 1 ? 0 : 1,
                      borderBottomColor: "#f3f4f6",
                    }}
                  >
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                      <Text style={{ fontSize: 13, fontWeight: "800", color: "#111827" }}>{day.work_date}</Text>
                      <InfoPill text={day.day_status} bg="#f8fafc" color="#475569" />
                    </View>
                    <Text style={{ color: "#374151", lineHeight: 20, fontSize: 12 }}>
                      Sessions: {day.total_sessions} | Total: {minutesToHoursLabel(day.total_minutes)}
                    </Text>
                    <Text style={{ color: "#374151", lineHeight: 20, fontSize: 12 }}>
                      In: {formatTime(day.first_clock_in_at)} | Out: {formatTime(day.last_clock_out_at)}
                    </Text>
                  </View>
                ))
              )}
            </CollapsibleSection>

            {/* ── PAY SETTINGS ── */}
            <CollapsibleSection title="Pay Settings" defaultOpen={false}>
              {!paySettings ? (
                <Text style={{ color: "#6b7280", fontSize: 13 }}>No pay settings found yet.</Text>
              ) : (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {[
                    { label: "Pay Type", value: paySettings.pay_type },
                    { label: "Currency", value: paySettings.currency },
                    { label: "Hourly Rate", value: formatMoney(Number(paySettings.hourly_rate || 0), paySettings.currency) },
                    { label: "Daily Rate", value: formatMoney(Number(paySettings.daily_rate || 0), paySettings.currency) },
                    { label: "Monthly Salary", value: formatMoney(Number(paySettings.monthly_salary || 0), paySettings.currency) },
                    { label: "Overtime Rate", value: formatMoney(Number(paySettings.overtime_hourly_rate || 0), paySettings.currency) },
                    { label: "Payroll Status", value: currentPayroll?.payroll_status || "draft" },
                  ].map((item) => (
                    <View
                      key={item.label}
                      style={{ flex: 1, minWidth: "45%", backgroundColor: "#f8fafc", borderRadius: 10, padding: 10, borderWidth: 1, borderColor: "#e5e7eb" }}
                    >
                      <Text style={{ fontSize: 10, color: "#6b7280", fontWeight: "700" }}>{item.label}</Text>
                      <Text style={{ fontSize: 13, fontWeight: "900", color: "#0f172a", marginTop: 2 }}>{item.value}</Text>
                    </View>
                  ))}
                </View>
              )}
            </CollapsibleSection>

            {/* ── ERROR DISPLAY ── */}
            {!!errorText && (
              <View style={{ borderWidth: 1, borderColor: "#fecaca", backgroundColor: "#fef2f2", borderRadius: 18, padding: 16, marginTop: 4 }}>
                <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 4, fontSize: 13 }}>Error</Text>
                <Text style={{ color: "#7f1d1d", fontSize: 13, lineHeight: 20 }}>{errorText}</Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
