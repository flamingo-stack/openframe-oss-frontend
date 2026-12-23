'use client';

import { Autocomplete, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { type AvatarOption, useOrganizationOptions } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { OrgAvatar } from '@/app/components/shared';
import { pluralNoun } from '@/lib/pluralize';
import { useProfileCustomerDeviceCounts, useProfileCustomers } from './use-profile-customers';

const CUSTOMER_SEARCH_DEBOUNCE_MS = 300;

function deviceCountDescription(count: number | null | undefined): string | undefined {
  if (count == null) return undefined;
  return `${count} ${pluralNoun(count, 'device')} in MDM`;
}

export function ProfileCustomersField({
  value,
  onChange,
  error,
  disabled,
  help,
}: {
  value: string[];
  onChange: (value: string[]) => void;
  error?: string;
  disabled?: boolean;
  help?: string;
}) {
  const [search, setSearch] = useState('');
  // In a loading scope (the form's record, or the page's gate, still out) the field reads nothing.
  const { options, isLoading } = useOrganizationOptions(
    useDebounce(search, CUSTOMER_SEARCH_DEBOUNCE_MS),
    !useLoadingScope(),
  );
  const selected = useProfileCustomers(value);
  const knownOptions = new Map<string, AvatarOption>(selected.options.map(option => [option.value, option]));
  for (const option of options) knownOptions.set(option.value, option);
  const counts = useProfileCustomerDeviceCounts([...knownOptions.keys()]);
  return (
    <div className="flex flex-col gap-[var(--spacing-system-xs)]">
      <Autocomplete
        multiple
        label="Customers"
        labelVariant="large"
        placeholder="Select Customers"
        options={Array.from(knownOptions.values(), option => {
          const count = counts.get(option.value);
          return {
            ...option,
            icon: <OrgAvatar name={option.label} imageUrl={option.imageUrl} />,
            description: deviceCountDescription(count),
          };
        })}
        value={value}
        onChange={onChange}
        onSearchChange={setSearch}
        disabled={disabled}
        loading={isLoading || selected.isLoading}
        invalid={Boolean(error)}
      />
      {error && (
        <p role="alert" className="text-ods-error text-h6">
          {error}
        </p>
      )}
      {help && <p className="text-ods-text-secondary text-h6">{help}</p>}
    </div>
  );
}
