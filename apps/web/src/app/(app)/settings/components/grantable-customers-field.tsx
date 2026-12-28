'use client';

import { Label, RadioGroupBlock } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useId } from 'react';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import type { CustomerOption } from '../hooks/use-grantable-access';
import { GrantableCustomerPicker } from './grantable-customer-picker';

interface GrantableCustomersFieldProps {
  /** null: every customer, those added later included. */
  value: CustomerOption[] | null;
  onChange: (customers: CustomerOption[] | null) => void;
  /** The only customers the signed-in person may give; null when they may give every one. */
  own: readonly CustomerOption[] | null;
  /** What naming customers costs, under the picker. */
  help?: string;
  error?: string;
  disabled?: boolean;
}

/**
 * The customers to give (`useGrantableAccess`): every one, or some picked by search. A person limited to some customers
 * is never offered every customer, only a pick among their own.
 */
export function GrantableCustomersField({ value, onChange, own, help, error, disabled }: GrantableCustomersFieldProps) {
  const id = useId();
  const labelId = `${id}-label`;
  const textId = `${id}-text`;
  // Searching every customer reads the customers list; a person's own come with their access.
  const search = usePermissionRequirement('CUSTOMERS_VIEW');
  const picks = own !== null || value !== null;

  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-[var(--spacing-system-xs)]">
      <Label variant="large" id={labelId}>
        Customers
      </Label>
      {own === null && (
        <RadioGroupBlock
          name={`${id}-choice`}
          aria-labelledby={labelId}
          variant="grouped"
          value={value === null ? 'every' : 'selected'}
          onValueChange={choice => onChange(choice === 'every' ? null : [])}
          disabled={disabled}
          options={[
            { value: 'every', label: 'Every customer', description: 'Including ones added later' },
            {
              value: 'selected',
              label: 'Selected customers',
              description: search.met ? undefined : search.reason,
              disabled: !search.met,
            },
          ]}
        />
      )}
      {picks && (
        <GrantableCustomerPicker
          value={value ?? []}
          onChange={onChange}
          own={own}
          describedBy={error || help ? textId : undefined}
          invalid={Boolean(error)}
          disabled={disabled}
        />
      )}
      {picks && (error || help) && (
        <div id={textId} className="flex flex-col gap-[var(--spacing-system-xxs)] text-h6">
          {error && (
            <p role="alert" className="text-ods-error">
              {error}
            </p>
          )}
          {help && <p className="text-ods-text-secondary">{help}</p>}
        </div>
      )}
    </div>
  );
}
