import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Tickets') };

/** RBAC (CU-17tkuw6b73x): the Tickets pages need View on Tickets; anyone else sees an access message (`AreaGate`). */
export default function TicketsLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="TICKETS_VIEW">{children}</AreaGate>;
}
