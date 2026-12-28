import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): the schedules need View on Script runs; anyone else sees an access message (`AreaGate`). */
export default function ScriptsSchedulesLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="SCRIPT_RUNS_VIEW">{children}</AreaGate>;
}
