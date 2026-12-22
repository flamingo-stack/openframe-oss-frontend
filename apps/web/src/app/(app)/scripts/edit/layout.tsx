import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): the script editor need View on Script library; anyone else sees an access message (`AreaGate`). */
export default function ScriptsEditLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="SCRIPT_LIBRARY_VIEW">{children}</AreaGate>;
}
