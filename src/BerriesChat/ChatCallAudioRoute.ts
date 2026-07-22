import {
  AndroidAudioTypePresets,
  AudioSession,
  type AppleAudioCategoryOption,
  type AppleAudioConfiguration,
} from "@livekit/react-native";
import { Platform } from "react-native";

type ChatCallAudioEngineState = {
  isPlayoutEnabled: boolean;
  isRecordingEnabled: boolean;
  preferSpeakerOutput: boolean;
};

let desiredSpeakerOutput = false;

const IOS_COMMON_OPTIONS: AppleAudioCategoryOption[] = [
  "allowBluetooth",
];

export function setDesiredChatCallSpeakerOutput(enabled: boolean) {
  desiredSpeakerOutput = enabled;
}

/**
 * Used by setupIOSAudioManagement at app startup. Keeping this tied to the
 * WebRTC audio-engine lifecycle prevents the remote track from becoming
 * silent after ringback audio is unloaded or after the mic engine restarts.
 */
export function getChatCallAppleAudioConfiguration(
  state: ChatCallAudioEngineState,
): AppleAudioConfiguration {
  if (!state.isPlayoutEnabled && !state.isRecordingEnabled) {
    return {
      audioCategory: "soloAmbient",
      audioCategoryOptions: [],
      audioMode: "default",
    };
  }

  const speaker = desiredSpeakerOutput;
  return {
    audioCategory: "playAndRecord",
    audioCategoryOptions: speaker
      ? [...IOS_COMMON_OPTIONS, "defaultToSpeaker"]
      : [...IOS_COMMON_OPTIONS],
    audioMode: speaker ? "videoChat" : "voiceChat",
  };
}

/** Configure the communication session before LiveKit connects. */
export async function prepareChatCallAudio(speakerEnabled: boolean) {
  setDesiredChatCallSpeakerOutput(speakerEnabled);

  await AudioSession.configureAudio({
    android: {
      audioTypeOptions: {
        ...AndroidAudioTypePresets.communication,
        forceHandleAudioRouting: true,
      },
      preferredOutputList: speakerEnabled
        ? ["speaker", "bluetooth", "headset", "earpiece"]
        : ["earpiece", "headset", "bluetooth", "speaker"],
    },
    ios: {
      defaultOutput: speakerEnabled ? "speaker" : "earpiece",
    },
  });

  await AudioSession.setDefaultRemoteAudioTrackVolume(1);

  // iOS activation is owned by setupIOSAudioManagement and follows the actual
  // WebRTC playout/recording engine. Android still requires explicit start.
  if (Platform.OS === "android") {
    await AudioSession.startAudioSession();
  }
}

/** Route received call audio to the earpiece or loudspeaker. */
export async function setChatCallAudioOutput(speakerEnabled: boolean) {
  setDesiredChatCallSpeakerOutput(speakerEnabled);

  if (Platform.OS === "ios") {
    await AudioSession.setAppleAudioConfiguration(
      getChatCallAppleAudioConfiguration({
        isPlayoutEnabled: true,
        isRecordingEnabled: true,
        preferSpeakerOutput: speakerEnabled,
      }),
    );
    await AudioSession.selectAudioOutput(
      speakerEnabled ? "force_speaker" : "default",
    );
    return;
  }

  if (Platform.OS === "android") {
    await AudioSession.configureAudio({
      android: {
        audioTypeOptions: {
          ...AndroidAudioTypePresets.communication,
          forceHandleAudioRouting: true,
        },
        preferredOutputList: speakerEnabled
          ? ["speaker", "bluetooth", "headset", "earpiece"]
          : ["earpiece", "headset", "bluetooth", "speaker"],
      },
    });

    const outputs = await AudioSession.getAudioOutputs();
    const order = speakerEnabled
      ? ["speaker", "bluetooth", "headset", "earpiece"]
      : ["earpiece", "headset", "bluetooth", "speaker"];
    const target = order.find((output) => outputs.includes(output));
    if (target) await AudioSession.selectAudioOutput(target);
  }
}

export async function stopChatCallAudio() {
  if (Platform.OS === "android") {
    await AudioSession.stopAudioSession();
  }
}
