import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): the script runs need View on Script runs; anyone else sees an access message (`AreaGate`). */
export default function ScriptsExecutionsLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="SCRIPT_RUNS_VIEW">{children}</AreaGate>;
}
