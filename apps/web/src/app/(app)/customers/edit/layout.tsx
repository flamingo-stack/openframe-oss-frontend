import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';

/**
 * RBAC (CU-17tkuw6b73x): a page that only changes a customer needs Manage on Customers (`AreaGate`). Its AI tabs need
 * Settings Manage as well and draw themselves disabled without it.
 */
export default function EditCustomerLayout({ children }: { children: ReactNode }) {
  return <AreaGate permission="CUSTOMERS_MANAGE">{children}</AreaGate>;
}
