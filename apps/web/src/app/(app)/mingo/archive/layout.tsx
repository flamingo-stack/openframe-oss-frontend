import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Chat Archive') };

/** RBAC (CU-17tkuw6b73x): archived chats are read with View on Mingo; anyone else sees an access message (`AreaGate`). */
export default function MingoArchiveLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="MINGO_VIEW">{children}</AreaGate>;
}
