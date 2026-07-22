import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ClassroomLayoutMode } from "./ClassroomTypes";

const PREFIX = "berries.classroom.sprint3.recovery";

export type ClassroomRecoveryState = {
  layoutMode: ClassroomLayoutMode;
  followTeacher: boolean;
  viewerMaterialId: string | null;
  savedAt: string;
};

const DEFAULT_RECOVERY: ClassroomRecoveryState = {
  layoutMode: "board",
  followTeacher: true,
  viewerMaterialId: null,
  savedAt: new Date(0).toISOString(),
};

export class ClassroomRecoveryEngine {
  private key(classroomId: string, userId: string): string {
    return `${PREFIX}.${classroomId}.${userId}`;
  }

  async load(classroomId: string, userId: string): Promise<ClassroomRecoveryState> {
    try {
      const raw = await AsyncStorage.getItem(this.key(classroomId, userId));
      if (!raw) return { ...DEFAULT_RECOVERY };
      const value = JSON.parse(raw) as Partial<ClassroomRecoveryState>;
      return {
        layoutMode: value.layoutMode || "board",
        followTeacher: value.followTeacher !== false,
        viewerMaterialId: value.viewerMaterialId || null,
        savedAt: value.savedAt || new Date(0).toISOString(),
      };
    } catch {
      return { ...DEFAULT_RECOVERY };
    }
  }

  async save(classroomId: string, userId: string, value: Omit<ClassroomRecoveryState, "savedAt">): Promise<void> {
    try {
      await AsyncStorage.setItem(this.key(classroomId, userId), JSON.stringify({ ...value, savedAt: new Date().toISOString() }));
    } catch {
      // Recovery is a convenience layer. A storage failure must never stop a lesson.
    }
  }

  async clear(classroomId: string, userId: string): Promise<void> {
    try { await AsyncStorage.removeItem(this.key(classroomId, userId)); } catch {}
  }
}
