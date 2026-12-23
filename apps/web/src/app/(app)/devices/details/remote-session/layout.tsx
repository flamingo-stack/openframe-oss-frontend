import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Remote Session Recording') };

/** RBAC (CU-17tkuw6b73x): a recording needs View on Remote sessions as well as on Devices (`AreaGate`). */
export default function RemoteSessionRecordingLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="REMOTE_SESSIONS_VIEW">{children}</AreaGate>;
}
