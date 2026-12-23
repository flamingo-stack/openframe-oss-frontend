import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Remote Sessions') };

/**
 * RBAC (CU-17tkuw6b73x): under Devices in the address, but the sessions need View on Remote sessions as well; anyone else
 * sees an access message (`AreaGate`).
 */
export default function RemoteSessionsLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="REMOTE_SESSIONS_VIEW">{children}</AreaGate>;
}
