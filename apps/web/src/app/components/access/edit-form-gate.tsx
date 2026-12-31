'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import type { Permission } from '@/lib/access';
import { AreaGate } from './area-gate';
import { EveryCustomerGate } from './every-customer-gate';

export interface EditFormGateProps {
  permission: Permission;
  children: ReactNode;
}

/**
 * A settings page opened in its edit form, whose values every customer shares: it needs the area's Manage and every
 * customer. A person limited to some customers may still read the page: the message leads to it.
 */
export function EditFormGate({ permission, children }: EditFormGateProps) {
  const readOnly = { label: 'View settings', href: withoutEdit(usePathname(), useSearchParams()) };
  return (
    <AreaGate permission={permission}>
      <EveryCustomerGate subject="This edit form" action={readOnly}>
        {children}
      </EveryCustomerGate>
    </AreaGate>
  );
}

/** The same address without the edit form: its tab and everything else it carries stay. */
function withoutEdit(pathname: string, searchParams: URLSearchParams): string {
  const params = new URLSearchParams(searchParams);
  params.delete('edit');
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}
