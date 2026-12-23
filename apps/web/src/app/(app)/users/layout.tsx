import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Users') };

/**
 * RBAC (CU-17tkuw6b73x): the Users pages need View on Customers, as the backend reads a customer's people; anyone else
 * sees an access message (`AreaGate`). Cloud tenants guards the integration itself: its pages, the directory groups and
 * the changes to a directory account.
 */
export default function UsersLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="CUSTOMERS_VIEW">{children}</AreaGate>;
}
