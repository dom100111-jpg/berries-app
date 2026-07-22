import { Asset } from "expo-asset";
import type { StudioAudioTrackKind } from "./StudioTypes";

export type StudioBuiltInAudio = {
  id: string;
  title: string;
  kind: Extract<StudioAudioTrackKind, "music" | "sound-effect">;
  durationMs: number;
  module: number;
};

export const STUDIO_BUILT_IN_AUDIO: StudioBuiltInAudio[] = [
  {
    id: "music-calm",
    title: "Calm Loop",
    kind: "music",
    durationMs: 6000,
    module: require("../../assets/studio-audio/music-calm.wav"),
  },
  {
    id: "music-bright",
    title: "Bright Loop",
    kind: "music",
    durationMs: 6000,
    module: require("../../assets/studio-audio/music-bright.wav"),
  },
  {
    id: "music-pulse",
    title: "Pulse Loop",
    kind: "music",
    durationMs: 6000,
    module: require("../../assets/studio-audio/music-pulse.wav"),
  },
  {
    id: "sfx-pop",
    title: "Pop",
    kind: "sound-effect",
    durationMs: 220,
    module: require("../../assets/studio-audio/sfx-pop.wav"),
  },
  {
    id: "sfx-click",
    title: "Click",
    kind: "sound-effect",
    durationMs: 120,
    module: require("../../assets/studio-audio/sfx-click.wav"),
  },
  {
    id: "sfx-chime",
    title: "Chime",
    kind: "sound-effect",
    durationMs: 660,
    module: require("../../assets/studio-audio/sfx-chime.wav"),
  },
  {
    id: "sfx-whoosh",
    title: "Whoosh",
    kind: "sound-effect",
    durationMs: 700,
    module: require("../../assets/studio-audio/sfx-whoosh.wav"),
  },
  {
    id: "sfx-success",
    title: "Success",
    kind: "sound-effect",
    durationMs: 640,
    module: require("../../assets/studio-audio/sfx-success.wav"),
  },
];

export async function resolveBuiltInAudioUri(item: StudioBuiltInAudio) {
  const asset = Asset.fromModule(item.module);
  if (!asset.localUri) await asset.downloadAsync();
  const uri = asset.localUri || asset.uri;
  if (!uri) throw new Error("This built-in audio file could not be loaded.");
  return uri;
}
