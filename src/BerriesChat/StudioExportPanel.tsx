import {
  Check,
  Download,
  Film,
  Share2,
  Square,
} from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import type {
  StudioProject,
  StudioVideoExportSettings,
  StudioVideoRenderJob,
  StudioVideoTimeline,
} from "./StudioTypes";
import {
  DEFAULT_VIDEO_EXPORT_SETTINGS,
  cancelStudioVideoRender,
  loadLatestStudioVideoRenderJob,
  loadStudioVideoRenderJob,
  requestStudioVideoRender,
  saveRenderedVideoToDevice,
  shareRenderedVideo,
  syncCompletedStudioVideoRenderJob,
  subscribeToStudioVideoRender,
} from "./StudioRenderEngine";

const resolutions: StudioVideoExportSettings["resolution"][] = ["480p", "720p", "1080p"];
const frameRates: StudioVideoExportSettings["frameRate"][] = [24, 30, 60];
const bitrates = [2, 4, 6, 10, 16];
const finalStatuses = new Set(["completed", "failed", "cancelled"]);

export default function StudioExportPanel({
  project,
  timeline,
  settings,
  onSettingsChange,
  onPrepareRender,
  onProjectRendered,
}: {
  project: StudioProject;
  timeline: StudioVideoTimeline;
  settings: StudioVideoExportSettings;
  onSettingsChange: (settings: StudioVideoExportSettings) => void;
  onPrepareRender?: () => Promise<StudioProject> | StudioProject;
  onProjectRendered: () => Promise<void> | void;
}) {
  const [job, setJob] = useState<StudioVideoRenderJob | null>(null);
  const [busy, setBusy] = useState(false);
  const syncedJobRef = useRef<string | null>(null);
  const active = Boolean(job && !finalStatuses.has(job.status));

  const handleJobChange = useCallback(
    async (next: StudioVideoRenderJob) => {
      setJob(next);
      if (
        next.status === "completed" &&
        next.output_url &&
        syncedJobRef.current !== next.id
      ) {
        syncedJobRef.current = next.id;
        await syncCompletedStudioVideoRenderJob(next);
        await onProjectRendered();
      }
    },
    [onProjectRendered]
  );

  useEffect(() => {
    let mounted = true;
    void loadLatestStudioVideoRenderJob(project.id)
      .then((latest) => {
        if (!mounted || !latest) return;
        if (latest.status === "completed" && latest.output_url) {
          void handleJobChange(latest);
        } else {
          setJob(latest);
        }
      })
      .catch(() => undefined);
    return () => { mounted = false; };
  }, [handleJobChange, project.id]);

  useEffect(() => {
    if (!job?.id || finalStatuses.has(job.status)) return;
    const unsubscribe = subscribeToStudioVideoRender(job.id, (next) => {
      void handleJobChange(next);
    });
    const timer = setInterval(() => {
      void loadStudioVideoRenderJob(job.id)
        .then((next) => void handleJobChange(next))
        .catch(() => undefined);
    }, 3500);
    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, [handleJobChange, job?.id, job?.status]);

  const estimated = useMemo(() => {
    const seconds = timeline.clips.reduce((total, clip) => total + Math.max(0.1, (clip.trimEndSeconds - clip.trimStartSeconds) / Math.max(0.1, clip.playbackRate)), 0);
    const multiplier = settings.resolution === "1080p" ? 1.8 : settings.resolution === "720p" ? 1.15 : 0.7;
    return Math.max(1, Math.round(seconds * settings.bitrateMbps * multiplier / 8));
  }, [settings, timeline.clips]);

  async function render() {
    if (active || busy) return;
    try {
      setBusy(true);
      const projectForRender = onPrepareRender
        ? await onPrepareRender()
        : project;
      const next = await requestStudioVideoRender(projectForRender, settings);
      setJob(next);
      syncedJobRef.current = null;
    } catch (error: any) {
      Alert.alert("Export video", error?.message || "Could not start the final video render.");
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!job || !active) return;
    try {
      setJob(await cancelStudioVideoRender(job.id));
    } catch (error: any) {
      Alert.alert("Cancel render", error?.message || "Could not cancel this render.");
    }
  }

  async function save() {
    if (!job) return;
    try {
      setBusy(true);
      await saveRenderedVideoToDevice(job);
      Alert.alert("Saved", "The final MP4 was saved to your device.");
    } catch (error: any) {
      Alert.alert("Save video", error?.message || "Could not save this video.");
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    if (!job) return;
    try {
      setBusy(true);
      await shareRenderedVideo(job);
    } catch (error: any) {
      Alert.alert("Share video", error?.message || "Could not share this video.");
    } finally {
      setBusy(false);
    }
  }

  const statusText = job
    ? job.status === "completed"
      ? "Final MP4 ready"
      : job.status === "failed"
        ? job.error_message || "Render failed"
        : job.status === "cancelled"
          ? "Render cancelled"
          : job.stage || "Preparing render"
    : "Choose quality, then render one final MP4 file.";

  return (
    <View style={styles.panel}>
      <View style={styles.headingRow}>
        <View style={styles.headingIcon}><Film size={20} color="#111827" /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Export final video</Text>
          <Text style={styles.hint}>{statusText}</Text>
        </View>
      </View>

      <Choice title="Resolution" values={resolutions} selected={settings.resolution} onSelect={(resolution) => onSettingsChange({ ...settings, resolution })} />
      <Choice title="Frame rate" values={frameRates} selected={settings.frameRate} suffix=" fps" onSelect={(frameRate) => onSettingsChange({ ...settings, frameRate })} />
      <Choice title="Bitrate" values={bitrates} selected={settings.bitrateMbps} suffix=" Mbps" onSelect={(bitrateMbps) => onSettingsChange({ ...settings, bitrateMbps })} />

      <Toggle label="Burn visible captions into the MP4" value={settings.includeCaptions} onChange={(includeCaptions) => onSettingsChange({ ...settings, includeCaptions })} />
      <Toggle label="Normalize the final audio mix" value={settings.normalizeAudio} onChange={(normalizeAudio) => onSettingsChange({ ...settings, normalizeAudio })} />

      <View style={styles.summary}>
        <Text style={styles.summaryText}>Estimated file size: about {estimated} MB</Text>
        <Text style={styles.summaryText}>Output: H.264 video + AAC audio in MP4</Text>
      </View>

      {job ? (
        <View style={styles.progressCard}>
          <View style={styles.progressTop}>
            <Text style={styles.progressTitle}>{job.status.replace(/_/g, " ")}</Text>
            <Text style={styles.progressPercent}>{Math.max(0, Math.min(100, job.progress || 0))}%</Text>
          </View>
          <View style={styles.track}><View style={[styles.fill, { width: `${Math.max(2, Math.min(100, job.progress || 0))}%` }]} /></View>
          {job.error_message ? <Text style={styles.error}>{job.error_message}</Text> : null}
        </View>
      ) : null}

      <View style={styles.actions}>
        {active ? (
          <Pressable onPress={() => void cancel()} style={[styles.action, styles.secondary]}>
            <Square size={17} color="#111827" fill="#111827" />
            <Text style={styles.secondaryText}>Cancel</Text>
          </Pressable>
        ) : (
          <Pressable onPress={() => void render()} disabled={busy} style={styles.action}>
            {busy ? <ActivityIndicator size="small" color="#fff" /> : <Film size={18} color="#fff" />}
            <Text style={styles.actionText}>{job?.status === "completed" ? "Render again" : "Render MP4"}</Text>
          </Pressable>
        )}

        {job?.status === "completed" ? (
          <>
            <Pressable onPress={() => void save()} disabled={busy} style={[styles.action, styles.secondary]}>
              <Download size={18} color="#111827" />
              <Text style={styles.secondaryText}>Save</Text>
            </Pressable>
            <Pressable onPress={() => void share()} disabled={busy} style={[styles.action, styles.secondary]}>
              <Share2 size={18} color="#111827" />
              <Text style={styles.secondaryText}>Share</Text>
            </Pressable>
          </>
        ) : null}
      </View>
    </View>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return <View style={styles.toggle}><Text style={styles.toggleText}>{label}</Text><Switch value={value} onValueChange={onChange} trackColor={{ false: "#3f3f46", true: "#2563eb" }} /></View>;
}

function Choice<T extends string | number>({ title, values, selected, suffix = "", onSelect }: { title: string; values: readonly T[]; selected: T; suffix?: string; onSelect: (value: T) => void }) {
  return (
    <View style={styles.choiceBlock}>
      <Text style={styles.choiceTitle}>{title}</Text>
      <View style={styles.choiceRow}>
        {values.map((value) => {
          const active = value === selected;
          return <Pressable key={String(value)} onPress={() => onSelect(value)} style={[styles.choice, active && styles.choiceActive]}>{active ? <Check size={13} color="#111827" /> : null}<Text style={[styles.choiceText, active && styles.choiceTextActive]}>{String(value)}{suffix}</Text></Pressable>;
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderRadius: 16, padding: 14, backgroundColor: "#18181b", gap: 14 },
  headingRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  headingIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  title: { color: "#fff", fontSize: 16, fontWeight: "900" },
  hint: { color: "#a1a1aa", fontSize: 11, lineHeight: 16, marginTop: 2 },
  choiceBlock: { gap: 7 },
  choiceTitle: { color: "#d4d4d8", fontSize: 11, fontWeight: "900", textTransform: "uppercase", letterSpacing: 0.6 },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choice: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 11, borderRadius: 9, backgroundColor: "#27272a", borderWidth: 1, borderColor: "#3f3f46" },
  choiceActive: { backgroundColor: "#fff", borderColor: "#fff" },
  choiceText: { color: "#d4d4d8", fontSize: 11, fontWeight: "800" },
  choiceTextActive: { color: "#111827" },
  toggle: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#3f3f46" },
  toggleText: { color: "#e4e4e7", fontSize: 12, fontWeight: "700", flex: 1 },
  summary: { borderRadius: 11, backgroundColor: "#27272a", padding: 11, gap: 4 },
  summaryText: { color: "#a1a1aa", fontSize: 11, fontWeight: "700" },
  progressCard: { gap: 8 },
  progressTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  progressTitle: { color: "#fff", fontSize: 12, fontWeight: "900", textTransform: "capitalize" },
  progressPercent: { color: "#a1a1aa", fontSize: 11, fontWeight: "900" },
  track: { height: 7, borderRadius: 4, overflow: "hidden", backgroundColor: "#3f3f46" },
  fill: { height: "100%", borderRadius: 4, backgroundColor: "#fff" },
  error: { color: "#fca5a5", fontSize: 11, lineHeight: 16 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: { minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 14, borderRadius: 11, backgroundColor: "#2563eb" },
  actionText: { color: "#fff", fontSize: 12, fontWeight: "900" },
  secondary: { backgroundColor: "#fff" },
  secondaryText: { color: "#111827", fontSize: 12, fontWeight: "900" },
});
