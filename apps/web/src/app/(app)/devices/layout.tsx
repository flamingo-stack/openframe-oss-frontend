import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Devices') };

/** RBAC (CU-17tkuw6b73x): the Devices pages need View on Devices; anyone else sees an access message (`AreaGate`). */
export default function DevicesLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="DEVICES_VIEW">{children}</AreaGate>;
}
