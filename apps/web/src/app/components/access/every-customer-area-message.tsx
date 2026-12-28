'use client';

import { useCustomerLimit } from '@/app/hooks/use-customer-limit';
import { everyCustomerPageMessage, pageRestrictedMessage, type Permission } from '@/lib/access';

/**
 * Why an area that needs every customer (`needsEveryCustomer`) is closed: to a person limited to some of them, their
 * customers, whatever their role; to anyone else, the role.
 */
export function EveryCustomerAreaMessage({ permission }: { permission: Permission }) {
  const message = useCustomerLimit() === 'limited' ? everyCustomerPageMessage : pageRestrictedMessage;
  return <>{message(permission)}</>;
}
