import { type Notify } from "@/components/ui";
import { StudentManager } from "./StudentManager";
import { ClassroomJoinRequestQueue } from "./ClassroomJoinRequestQueue";
import type { ArenaData } from "@/lib/types";

export function StudentsView({ data, classroomId, notify, refreshClassroomDomain }: {
  data: ArenaData;
  classroomId: string;
  notify: Notify;
  refreshClassroomDomain: (preferredClassroomId?: string) => Promise<void>;
}) {
  return (
    <>
      {/* R-07: pending join requests next to the roster; hidden when join links are OFF. */}
      <ClassroomJoinRequestQueue
        key={classroomId}
        classroomId={classroomId}
        notify={notify}
        title="Pedidos aguardando"
        className="classroom-settings-card"
        testId="classroom-students-join-requests"
        onDecided={() => refreshClassroomDomain(classroomId)}
      />
      <StudentManager
        data={data}
        classroomId={classroomId}
        notify={notify}
        refreshClassroomDomain={refreshClassroomDomain}
        showSummary
        showPageHeader
      />
    </>
  );
}
