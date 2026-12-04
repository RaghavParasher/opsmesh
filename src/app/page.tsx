import { OpsMeshWorkbench } from "@/components/OpsMeshWorkbench";
import { getStoreSnapshot } from "@/lib/store/incidentStore";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const snapshot = getStoreSnapshot();

  return (
    <OpsMeshWorkbench
      initialIncidents={snapshot.incidents}
      initialRunbooks={snapshot.runbooks}
      initialAuditLog={snapshot.auditLog}
    />
  );
}
