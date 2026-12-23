import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): the new script page needs View on Script library, and since it only changes things, Manage
 * too; anyone else sees an access message (`AreaGate`).
 */
export default function ScriptsNewLayout({ children }: { children: ReactNode }) {
  return (
    <AreaGate permission="SCRIPT_LIBRARY_VIEW">
      <AreaGate permission="SCRIPT_LIBRARY_MANAGE">{children}</AreaGate>
    </AreaGate>
  );
}
