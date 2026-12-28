import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Audit event') };

/** RBAC (CU-17tkuw6b73x): Logs is open to every staff member, an audit event needs View on the Audit log (`AreaGate`). */
export default function AuditEventLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="AUDIT_LOG_VIEW">{children}</AreaGate>;
}
