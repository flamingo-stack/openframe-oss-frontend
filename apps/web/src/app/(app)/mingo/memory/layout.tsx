import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Memory') };

/** RBAC (CU-17tkuw6b73x): Memory is read with View on Mingo; anyone else sees an access message (`AreaGate`). */
export default function MingoMemoryLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="MINGO_VIEW">{children}</AreaGate>;
}
