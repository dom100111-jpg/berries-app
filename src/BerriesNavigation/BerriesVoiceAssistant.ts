// src/BerriesNavigation/BerriesVoiceAssistant.ts
// Google Maps-style voice guidance with natural timing and phrasing

import * as Speech from "expo-speech";
import { Platform } from "react-native";
import { BerriesNavigationSnapshot } from "./NavigationTypes";

export type BerriesVoiceConfig = {
  enabled: boolean;
  rate?: number; // 0.5 - 2.0
  pitch?: number; // 0.5 - 2.0
  volume?: number; // 0 - 1.0
  language?: string;
};

export type VoicePromptKind =
  | "maneuver"
  | "approaching_maneuver"
  | "arrival"
  | "recalculating"
  | "reroute_required";

type VoiceQueueItem = {
  id: string;
  text: string;
  kind: VoicePromptKind;
  timestamp: number;
  distance?: number;
  priority: number; // higher = more important
};

const DEFAULT_CONFIG: BerriesVoiceConfig = {
  enabled: true,
  rate: 0.95,
  pitch: 1.0,
  volume: 1.0,
  language: "en-US",
};

export class BerriesVoiceAssistant {
  private config: BerriesVoiceConfig;
  private queue: VoiceQueueItem[] = [];
  private currentSpeaking: VoiceQueueItem | null = null;
  private lastAnnouncedDistance: number | null = null;
  private lastAnnouncementId: string | null = null;
  private queueTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(config?: BerriesVoiceConfig) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  configure(config: BerriesVoiceConfig) {
    this.config = { ...this.config, ...config };
  }

  /**
   * Process navigation snapshot and queue appropriate voice prompts
   * Called on each GPS update
   */
  processSnapshot(snapshot: BerriesNavigationSnapshot) {
    if (!this.config.enabled || !snapshot.isNavigating) return;

    const distanceToTurn = snapshot.distanceToStepMeters;
    const distanceToDestination = snapshot.distanceToDestinationMeters;
    const instruction = snapshot.instruction || snapshot.spokenInstruction;

    if (!instruction || distanceToTurn === null || distanceToTurn === undefined) {
      return;
    }

    // Announce approaching maneuver at specific distances (like Google Maps)
    this.announceIfApproaching(instruction, distanceToTurn);

    // Announce arrival when very close
    if (distanceToDestination !== null && distanceToDestination < 70) {
      this.announceArrival(distanceToDestination);
    }
  }

  /**
   * Speaks the instruction from the current navigation snapshot
   */
  speakCurrentInstruction(snapshot: BerriesNavigationSnapshot) {
    if (!this.config.enabled) return;
    const text = snapshot.spokenInstruction || snapshot.instruction;
    if (!text) return;

    // Stop current speech and say this immediately
    this.stop().then(() => {
      this.queueVoice(
        text,
        "maneuver",
        10, // highest priority to override anything else
        snapshot.distanceToStepMeters ?? undefined
      );
    });
  }

  /**
   * Queue a voice announcement with proper timing
   */
  private announceIfApproaching(instruction: string, distanceMeters: number) {
    // Only announce at key distances to avoid spam
    const announcementDistance = this.getAnnouncementDistance(distanceMeters);
    if (announcementDistance === null) return;

    const id = `maneuver-${instruction}`;
    if (this.lastAnnouncementId === id) return; // Already announced this maneuver

    this.queueVoice(
      this.buildManeuverVoice(instruction),
      "maneuver",
      3, // higher priority
      distanceMeters
    );
  }

  /**
   * Get the ideal announcement distance for a maneuver
   * Google Maps announces ~300m away for highways, ~150m for city streets
   */
  private getAnnouncementDistance(distanceMeters: number): number | null {
    // Announce once per maneuver at these distance ranges
    if (distanceMeters > 280 && distanceMeters <= 320) {
      return 300; // "In 300 meters, turn right..."
    }
    if (distanceMeters > 130 && distanceMeters <= 160) {
      return 150; // "In 150 meters, turn left..."
    }
    if (distanceMeters > 60 && distanceMeters <= 90) {
      return 75; // "Turn right ahead..."
    }
    return null;
  }

  /**
   * Announce when arriving at destination
   */
  private announceArrival(distanceMeters: number) {
    if (this.lastAnnouncementId === "arrival") return;

    if (distanceMeters < 30) {
      this.queueVoice("Your destination is on the right", "arrival", 5, distanceMeters);
    } else if (distanceMeters < 70) {
      this.queueVoice("Your destination is ahead", "arrival", 5, distanceMeters);
    }
  }

  /**
   * Build natural voice text for a maneuver (Google Maps style)
   */
  private buildManeuverVoice(instruction: string): string {
    const clean = instruction.toLowerCase();

    // Extract distance prefix if present
    let voiceText = instruction;

    // Make voice natural like Google Maps
    if (clean.includes("turn left")) {
      voiceText = instruction.replace(/turn left/i, "Turn left");
    } else if (clean.includes("turn right")) {
      voiceText = instruction.replace(/turn right/i, "Turn right");
    } else if (clean.includes("slight left")) {
      voiceText = instruction.replace(/slight left/i, "Keep left");
    } else if (clean.includes("slight right")) {
      voiceText = instruction.replace(/slight right/i, "Keep right");
    } else if (clean.includes("u-turn") || clean.includes("uturn")) {
      voiceText = "Make a U-turn";
    } else if (clean.includes("destination")) {
      voiceText = "You have arrived at your destination";
    }

    return voiceText;
  }

  /**
   * Announce reroute event
   */
  async announceReroute(reason: string = "off_route") {
    if (!this.config.enabled) return;

    await this.stop(); // Stop current speech

    const text =
      reason === "off_route"
        ? "Recalculating route"
        : reason === "traffic"
          ? "Recalculating for lighter traffic"
          : "Recalculating route";

    await this.speak(text, "recalculating", 4);
  }

  /**
   * Queue a voice prompt
   */
  private queueVoice(
    text: string,
    kind: VoicePromptKind,
    priority: number,
    distance?: number
  ) {
    const id = `${kind}-${Date.now()}`;

    const item: VoiceQueueItem = {
      id,
      text,
      kind,
      timestamp: Date.now(),
      distance,
      priority,
    };

    this.queue.push(item);
    this.queue.sort((a, b) => b.priority - a.priority); // Sort by priority

    this.processQueue();
  }

  /**
   * Process the voice queue
   */
  private processQueue() {
    if (this.currentSpeaking) return; // Already speaking

    if (this.queueTimer) clearTimeout(this.queueTimer);

    if (this.queue.length === 0) return;

    const nextItem = this.queue.shift();
    if (!nextItem) return;

    this.currentSpeaking = nextItem;
    this.lastAnnouncementId = nextItem.kind === "maneuver" ? `maneuver-${nextItem.text}` : null;

    this.speak(nextItem.text, nextItem.kind)
      .then(() => {
        this.currentSpeaking = null;
        this.queueTimer = setTimeout(() => this.processQueue(), 300);
      })
      .catch((error) => {
        console.warn("[BerriesVoice] Speech error:", error);
        this.currentSpeaking = null;
        this.queueTimer = setTimeout(() => this.processQueue(), 1000);
      });
  }

  /**
   * Speak text using TTS (Text-to-Speech)
   */
  private async speak(text: string, kind: VoicePromptKind, priority: number = 1): Promise<void> {
    if (!this.config.enabled) return;

    try {
      // Stop any current speech
      await Speech.stop();

      // Speak with Google Maps-like settings
      await Speech.speak(text, {
        language: this.config.language,
        rate: this.config.rate,
        pitch: this.config.pitch,
        volume: this.config.volume,
        // iOS and Android have different properties
        ...(Platform.OS === "ios" && { voice: "default" }),
        onDone: () => {
          this.currentSpeaking = null;
          this.processQueue();
        },
        onError: () => {
          this.currentSpeaking = null;
          this.processQueue();
        },
      });
    } catch (error) {
      console.warn("[BerriesVoice] TTS error:", error);
    }
  }

  /**
   * Stop current speech
   */
  async stop() {
    try {
      await Speech.stop();
    } catch (error) {
      // Ignore errors
    }
    this.currentSpeaking = null;
    this.queue = [];
    if (this.queueTimer) clearTimeout(this.queueTimer);
  }

  /**
   * Clear the queue without stopping current speech
   */
  clearQueue() {
    this.queue = [];
  }

  /**
   * Enable or disable voice guidance
   */
  setEnabled(enabled: boolean) {
    this.config.enabled = enabled;
    if (!enabled) {
      this.stop();
    }
  }

  isEnabled() {
    return this.config.enabled;
  }

  isSpeaking() {
    return this.currentSpeaking !== null;
  }
}

export default BerriesVoiceAssistant;
