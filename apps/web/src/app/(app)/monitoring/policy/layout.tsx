import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): a policy's pages need View on Monitoring; anyone else sees an access message (`AreaGate`). */
export default function MonitoringPolicyLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="MONITORING_VIEW">{children}</AreaGate>;
}
