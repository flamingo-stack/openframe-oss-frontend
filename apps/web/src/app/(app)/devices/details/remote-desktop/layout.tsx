import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { RemoteToolsGate } from '@/app/components/access/remote-tools-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Remote Desktop') };

/**
 * RBAC (CU-17tkuw6b73x): MeshCentral, through the gateway's `/ws/tools/**`, which the backend opens only to the Owner
 * and Admins with Remote sessions Manage; anyone else sees an access message (`RemoteToolsGate`).
 */
export default function RemoteDesktopLayout({ children }: { children: ReactNode }) {
  return <RemoteToolsGate>{children}</RemoteToolsGate>;
}
