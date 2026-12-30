'use client';

import { EVERY_CUSTOMER_REASON, type Permission } from '@/lib/access';
import { useCustomerLimit } from './use-customer-limit';
import { usePermissionRequirement } from './use-permission-gate';

/**
 * Every customer alone, with no role asked: for what the UI opens to any role today and the backend only to a person
 * with every customer (the company's name, website and logo in the first setup).
 */
export function useEveryCustomerOnly(): { met: boolean; reason: string } {
  return { met: useCustomerLimit() !== 'limited', reason: EVERY_CUSTOMER_REASON };
}

/**
 * `usePermissionRequirement` for what every customer shares: a tenant-wide default, a mailbox for all of them. The
 * backend opens it only to a person with every customer, whatever their role, so a limited one sees the control disabled
 * with that reason. The role's own reason comes first: it is the one that applies with more customers too.
 */
export function useEveryCustomerRequirement(permission: Permission): { met: boolean; reason: string } {
  const role = usePermissionRequirement(permission);
  const everyCustomer = useEveryCustomerOnly();
  return role.met && !everyCustomer.met ? everyCustomer : role;
}
