import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): reconnecting a tenant only changes it, and the page mints a consent link as it mounts: it
 * needs Manage on Cloud tenants (v1 and v2 alike). Without it the link shows the read-only message and the page is not
 * mounted, so no refused write is sent.
 */
export default function ReconnectTenantLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="CLOUD_TENANTS_MANAGE">{children}</AreaGate>;
}
