import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): a script's pages need View on Script library; anyone else sees an access message (`AreaGate`). */
export default function ScriptsDetailsLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="SCRIPT_LIBRARY_VIEW">{children}</AreaGate>;
}
