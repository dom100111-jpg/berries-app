// src/BerriesMap/BerriesMapVoiceSupervisor.ts

import { VoiceEngine } from "../BerriesNavigation/VoiceEngine";

export class BerriesMapVoiceSupervisor {
  private voice: VoiceEngine;
  private lastStepIndex = -1;
  private lastRerouteAt = 0;

  constructor(voice: VoiceEngine) {
    this.voice = voice;
  }

  reset() {
    this.lastStepIndex = -1;
    this.lastRerouteAt = 0;
  }

  async announceNavigationStarted() {
    await this.voice.announceNavigationStarted();
  }

  async announceStep(stepIndex: number, instruction: string) {
    if (stepIndex === this.lastStepIndex) return;

    this.lastStepIndex = stepIndex;

    await this.voice.speak(instruction, `step-${stepIndex}`, 100);
  }

  async announceReroute() {
    const now = Date.now();

    if (now - this.lastRerouteAt < 10000) return;

    this.lastRerouteAt = now;

    await this.voice.announceRerouting();
  }

  async announceArrival(side?: "left" | "right") {
    await this.voice.announceArrival(side);
  }

  stop() {
    this.voice.stop();
  }
}