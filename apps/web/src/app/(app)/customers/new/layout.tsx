import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/** RBAC (CU-17tkuw6b73x): a page that only creates a customer needs Manage on Customers (`AreaGate`). */
export default function NewCustomerLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="CUSTOMERS_MANAGE">{children}</AreaGate>;
}
