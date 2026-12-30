import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Needs approval') };

/** RBAC (CU-17tkuw6b73x): approval requests are read and decided with View on Mingo; anyone else sees an access message (`AreaGate`). */
export default function ApprovalsLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="MINGO_VIEW">{children}</AreaGate>;
}
