'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import type { Permission } from '@/lib/access';
import { AreaGate } from './area-gate';
import { EveryCustomerGate } from './every-customer-gate';

interface EditLinkGateProps {
  permission: Permission;
  children: ReactNode;
}

/**
 * `?edit=true` opens a settings page in its edit form (the customers' "Edit Default Appearance" and "Edit Default
 * Guardrails" link so). That form only changes the area, so it needs the area's Manage (RBAC, CU-17tkuw6b73x), and it
 * changes what every customer shares, so it needs every customer (CU-17tkuw6b742): without either the link shows the
 * access message rather than an editor whose Save the backend refuses. Without the param the page needs nothing here:
 * its View is the layout's, and its Edit draws its own requirement.
 */
export function EditLinkGate(props: EditLinkGateProps) {
  const editLink = useSearchParams().get('edit') === 'true';
  return editLink ? <EditFormGate {...props} /> : props.children;
}

/** A person limited to some customers may still read the page: the message leads to it. */
function EditFormGate({ permission, children }: EditLinkGateProps) {
  const readOnly = { label: 'View settings', href: withoutEdit(usePathname(), useSearchParams()) };
  return (
    <AreaGate permission={permission}>
      <EveryCustomerGate subject="This edit form" back={readOnly}>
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
