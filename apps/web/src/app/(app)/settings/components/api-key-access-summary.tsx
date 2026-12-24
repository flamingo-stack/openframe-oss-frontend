'use client';

import type { ReactNode } from 'react';
import { pluralize } from '@/lib/pluralize';
import type { KeyAccessView } from '../utils/api-key-access';

/** The key's role, saying so when it is its owner's. */
export function keyRoleText({ role, followsOwner }: KeyAccessView): string {
  return followsOwner ? `${role} (follows yours)` : role;
}

/** Every customer the key names, one a line; the count alone where no name may be read. */
export function KeyCustomersList({ access }: { access: KeyAccessView }) {
  const { customers, customerNames, unnamedCustomers } = access;
  if (customerNames.length === 0) return customers;
  return (
    <ul className="flex flex-col">
      {customerNames.map((name, index) => (
        // Two customers may share a name; the list is never reordered while it is shown.
        <li key={`${index}-${name}`} className="[overflow-wrap:anywhere]">
          {name}
        </li>
      ))}
      {unnamedCustomers > 0 && <li>{pluralize(unnamedCustomers, 'more customer')}</li>}
    </ul>
  );
}

interface ApiKeyAccessSummaryProps {
  access: KeyAccessView;
  /** Rows above the role: the key's name. */
  before?: ReadonlyArray<{ label: string; value: ReactNode }>;
  /** Rows under the customers: the expiry. */
  after?: ReadonlyArray<{ label: string; value: ReactNode }>;
}

/** A key's role and customers, read-only, as a list of terms. */
export function ApiKeyAccessSummary({ access, before = [], after = [] }: ApiKeyAccessSummaryProps) {
  const rows = [
    ...before,
    { label: 'Role', value: keyRoleText(access) },
    { label: 'Customers', value: <KeyCustomersList access={access} /> },
    ...after,
  ];
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-[var(--spacing-system-l)] gap-y-[var(--spacing-system-xs)] text-h4">
      {rows.map(({ label, value }) => (
        <div key={label} className="contents">
          <dt className="text-ods-text-secondary">{label}</dt>
          <dd className="text-ods-text-primary [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
