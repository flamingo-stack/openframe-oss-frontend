import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Device Guardrails') };

/**
 * RBAC (CU-17tkuw6b73x): the remote access policy is read with View on Remote sessions; anyone else sees an access
 * message (`AreaGate`). Changing it is Settings Manage.
 */
export default function DeviceGuardrailsLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="REMOTE_SESSIONS_VIEW">{children}</AreaGate>;
}
