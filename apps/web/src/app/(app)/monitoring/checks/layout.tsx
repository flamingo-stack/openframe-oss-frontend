import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Checks') };

/** RBAC (CU-17tkuw6b73x): the health checks need View on Monitoring; anyone else sees an access message (`AreaGate`). */
export default function MonitoringChecksLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="MONITORING_VIEW">{children}</AreaGate>;
}
