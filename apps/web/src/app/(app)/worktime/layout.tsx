import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Worktime') };

/** RBAC (CU-17tkuw6b73x): the Worktime pages need View on Time entries; anyone else sees an access message (`AreaGate`). */
export default function WorktimeLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="TIME_ENTRIES_VIEW">{children}</AreaGate>;
}
