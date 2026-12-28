import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): the possible duplicates are read under Cloud tenants, so their page needs that View as well as
 * the customer's (`AreaGate`).
 */
export default function PossibleDuplicatesLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="CLOUD_TENANTS_VIEW">{children}</AreaGate>;
}
