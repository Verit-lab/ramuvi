import type { Classroom } from "@/lib/types";
import type { Journey } from "@/lib/journey-api";

export type StudyVisibilityWarning = {
  publishedCount: number;
  classroomName: string;
};

/** Only a published Journey hidden by the classroom access flag needs a teacher warning. */
export function teacherStudyVisibilityWarning(
  classroom: Pick<Classroom, "name" | "active" | "studentStudyAccessEnabled">,
  journeys: Pick<Journey, "status">[],
): StudyVisibilityWarning | null {
  if (classroom.active === false || classroom.studentStudyAccessEnabled === true) return null;
  const publishedCount = journeys.filter((journey) => journey.status === "PUBLISHED").length;
  if (!publishedCount) return null;
  return { publishedCount, classroomName: classroom.name };
}
