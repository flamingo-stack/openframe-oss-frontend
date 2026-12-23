import type { ReactNode } from 'react';
import { AdminRoleGate } from '@/app/components/access/admin-role-gate';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): a policy's pages need View on Monitoring, and they read Fleet through the gateway's
 * `/tools/**`, which the backend opens only to the Owner and Admins (`AdminRoleGate`); anyone else sees an access
 * message.
 */
export default function MonitoringPolicyLayout({ children }: { children: ReactNode }) {
  return (
    <AreaGate permission="MONITORING_VIEW">
      <AdminRoleGate>{children}</AdminRoleGate>
    </AreaGate>
  );
}
