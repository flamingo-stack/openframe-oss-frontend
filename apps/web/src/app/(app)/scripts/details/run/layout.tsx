import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): Run Script only runs the script on devices: Manage on Script runs, inside the script pages'
 * View gate.
 */
export default function RunScriptLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="SCRIPT_RUNS_MANAGE">{children}</AreaGate>;
}
