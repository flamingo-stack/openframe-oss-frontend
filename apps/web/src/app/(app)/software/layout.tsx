import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Software') };

/** RBAC (CU-17tkuw6b73x): the Software pages need View on Software; anyone else sees an access message (`AreaGate`). */
export default function SoftwareLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="SOFTWARE_VIEW">{children}</AreaGate>;
}
