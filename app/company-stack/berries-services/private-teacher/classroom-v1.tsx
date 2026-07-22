import { useLocalSearchParams } from "expo-router";
import React from "react";
import { LiveClassroomScreen } from "../../../../src/BerriesClassroom";

export default function PrivateTeacherClassroomRoute() {
  const params = useLocalSearchParams<{ classroomId?: string | string[] }>();
  const classroomId = Array.isArray(params.classroomId) ? params.classroomId[0] : params.classroomId;
  return <LiveClassroomScreen classroomId={String(classroomId || "")} />;
}
