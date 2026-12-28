import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): the archived scripts need View on Script library; anyone else sees an access message (`AreaGate`). */
export default function ScriptsArchivedLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="SCRIPT_LIBRARY_VIEW">{children}</AreaGate>;
}
