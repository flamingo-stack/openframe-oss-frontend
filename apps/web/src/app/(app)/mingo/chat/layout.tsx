import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Mingo Chat') };

/** RBAC (CU-17tkuw6b73x): a chat is read with View on Mingo; a link to one (a notification, an old bookmark) shows anyone else an access message. */
export default function MingoChatLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="MINGO_VIEW">{children}</AreaGate>;
}
