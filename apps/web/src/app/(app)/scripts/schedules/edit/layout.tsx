import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): editing a schedule only changes things: Manage on Script runs, inside the schedules' View gate. */
export default function EditScheduleLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="SCRIPT_RUNS_MANAGE">{children}</AreaGate>;
}
