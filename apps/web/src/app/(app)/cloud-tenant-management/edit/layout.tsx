import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): Edit Integration only changes the tenant: the page needs Manage on Cloud tenants (v1 and v2
 * alike). Without it the link shows the read-only message and the form is not mounted.
 */
export default function EditTenantLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="CLOUD_TENANTS_MANAGE">{children}</AreaGate>;
}
