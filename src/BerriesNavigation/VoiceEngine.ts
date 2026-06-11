import * as Speech from "expo-speech";
import { Audio } from "expo-av";
import {
  logVoiceInstruction,
  logVoicePlayed,
  logVoiceError,
} from "../BerriesMap/BerriesVoiceEvents";

type VoiceContext = {
  requestId?: string | null;
  userId?: string | null;
  providerId?: string | null;
  routeSessionId?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

export class VoiceEngine {
  private lastKey = "";
  private lastSpokenAt = 0;
  private language = "en-US";
  private context: VoiceContext = {};
  private queue: {
    text: string;
    key: string;
    priority: number;
    context?: VoiceContext;
  }[] = [];
  private speaking = false;
  private ready = false;

  async setup() {
    if (this.ready) return;

    try {
      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });

      this.ready = true;
    } catch {
      this.ready = false;
    }
  }

  setContext(context: VoiceContext) {
    this.context = { ...this.context, ...context };
  }

  clearContext() {
    this.context = {};
  }

  setLanguage(language: string) {
    this.language = language || "en-US";
  }

  getLanguage() {
    return this.language;
  }

  async speak(text: string, key?: string, priority = 1, context?: VoiceContext) {
    const clean = String(text || "").trim();
    if (!clean) return;

    const safeKey = key || clean;
    const now = Date.now();

    if (safeKey === this.lastKey && now - this.lastSpokenAt < 7000) return;

    this.queue.push({
      text: clean,
      key: safeKey,
      priority,
      context,
    });

    this.queue.sort((a, b) => b.priority - a.priority);
    this.processQueue();
  }

  async announceRerouting() {
    return this.speak("Rerouting", "rerouting", 100);
  }

  async announceNavigationStarted() {
    return this.speak("Navigation started", "navigation-started", 100);
  }

  async announceArrival(side?: "left" | "right") {
    if (side === "left") {
      return this.speak("Destination is on the left. You have arrived.", "arrival-left", 100);
    }

    if (side === "right") {
      return this.speak("Destination is on the right. You have arrived.", "arrival-right", 100);
    }

    return this.speak("You have arrived at your destination.", "arrival", 100);
  }

  private async logInstruction(item: { text: string; context?: VoiceContext }) {
    const merged = { ...this.context, ...(item.context ?? {}) };

    if (!merged.requestId || !merged.userId) return;

    try {
      await logVoiceInstruction({
        requestId: merged.requestId,
        userId: merged.userId,
        providerId: merged.providerId ?? null,
        routeSessionId: merged.routeSessionId ?? null,
        message: item.text,
        language: this.language,
        latitude: merged.latitude ?? null,
        longitude: merged.longitude ?? null,
      });
    } catch {}
  }

  private async logPlayed(item: { text: string; context?: VoiceContext }) {
    const merged = { ...this.context, ...(item.context ?? {}) };

    if (!merged.requestId || !merged.userId) return;

    try {
      await logVoicePlayed({
        requestId: merged.requestId,
        userId: merged.userId,
        providerId: merged.providerId ?? null,
        routeSessionId: merged.routeSessionId ?? null,
        message: item.text,
      });
    } catch {}
  }

  private async logError(item: {
    text: string;
    context?: VoiceContext;
    errorMessage: string;
  }) {
    const merged = { ...this.context, ...(item.context ?? {}) };

    if (!merged.requestId || !merged.userId) return;

    try {
      await logVoiceError({
        requestId: merged.requestId,
        userId: merged.userId,
        providerId: merged.providerId ?? null,
        routeSessionId: merged.routeSessionId ?? null,
        errorMessage: item.errorMessage,
      });
    } catch {}
  }

  private async processQueue() {
    if (this.speaking) return;

    const item = this.queue.shift();
    if (!item) return;

    this.speaking = true;
    this.lastKey = item.key;
    this.lastSpokenAt = Date.now();

    await this.setup();
    await this.logInstruction({ text: item.text, context: item.context });

    try {
      Speech.stop();

      setTimeout(() => {
        Speech.speak(item.text, {
          language: this.language,
          rate: 0.5,
          pitch: 1,

         onDone: () => {
  this.logPlayed({
    text: item.text,
    context: item.context,
  });

  this.speaking = false;
  this.processQueue();
},

          onError: (error: any) => {
  this.logError({
    text: item.text,
    context: item.context,
    errorMessage:
      error?.message ?? "Voice instruction failed",
  });

  this.speaking = false;
  this.processQueue();
},
        });
      }, 120);
    } catch (error: any) {
      await this.logError({
        text: item.text,
        context: item.context,
        errorMessage: error?.message ?? "Voice failed",
      });

      this.speaking = false;
      this.processQueue();
    }
  }

  stop() {
    this.queue = [];
    this.speaking = false;
    Speech.stop();
  }

  reset() {
    this.lastKey = "";
    this.lastSpokenAt = 0;
    this.queue = [];
    this.speaking = false;
  }
}