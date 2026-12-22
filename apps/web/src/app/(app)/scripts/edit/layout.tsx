import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): the script editor needs View on Script library, and since it only changes things, Manage too;
 * anyone else sees an access message (`AreaGate`).
 */
export default function ScriptsEditLayout({ children }: { children: ReactNode }) {
  return (
    <AreaGate permission="SCRIPT_LIBRARY_VIEW">
      <AreaGate permission="SCRIPT_LIBRARY_MANAGE">{children}</AreaGate>
    </AreaGate>
  );
}
