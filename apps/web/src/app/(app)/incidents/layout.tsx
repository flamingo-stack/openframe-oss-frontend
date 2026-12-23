import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Incidents') };

/** RBAC (CU-17tkuw6b73x): the Incidents pages need View on Incidents; anyone else sees an access message (`AreaGate`). */
export default function IncidentsLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="INCIDENTS_VIEW">{children}</AreaGate>;
}
