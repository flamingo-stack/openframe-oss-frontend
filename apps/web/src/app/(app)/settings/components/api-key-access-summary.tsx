'use client';

import type { ReactNode } from 'react';
import { type KeyAccessView, keyRoleText } from '../utils/api-key-access';
import { KeyCustomersList } from './key-customers-list';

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
