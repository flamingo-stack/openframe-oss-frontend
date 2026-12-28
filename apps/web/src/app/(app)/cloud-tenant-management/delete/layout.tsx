import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): deleting a tenant's connection only changes it: the page needs Manage on Cloud tenants.
 * Without it the link shows the read-only message and the page is not mounted.
 */
export default function DeleteTenantLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="CLOUD_TENANTS_MANAGE">{children}</AreaGate>;
}
