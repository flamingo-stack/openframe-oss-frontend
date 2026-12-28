import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): a directory group is read under Cloud tenants, so its page needs that View as well as the
 * customer's (`AreaGate`).
 */
export default function CustomerGroupLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="CLOUD_TENANTS_VIEW">{children}</AreaGate>;
}
