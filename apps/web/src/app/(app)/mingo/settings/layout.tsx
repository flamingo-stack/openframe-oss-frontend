import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Mingo Settings') };

/** RBAC (CU-17tkuw6b73x): Fae's guardrails are read with View on Settings; anyone else sees an access message (`AreaGate`). */
export default function MingoSettingsLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="SETTINGS_VIEW">{children}</AreaGate>;
}
