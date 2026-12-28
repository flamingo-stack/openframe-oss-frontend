import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { routeTitle } from '@/lib/route-title';

export const metadata: Metadata = { title: routeTitle('Customers') };

/** RBAC (CU-17tkuw6b73x): the Customers pages need View on Customers; anyone else sees an access message (`AreaGate`). */
export default function CustomersLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="CUSTOMERS_VIEW">{children}</AreaGate>;
}
