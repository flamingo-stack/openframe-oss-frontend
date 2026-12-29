'use client';

import { Autocomplete } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { useOrganizationOptions } from '@/app/(app)/tickets/hooks/use-ticket-options';
import type { CustomerOption } from '../hooks/use-grantable-access';

const CUSTOMER_SEARCH_DEBOUNCE_MS = 300;

interface GrantableCustomerPickerProps {
  value: CustomerOption[];
  onChange: (customers: CustomerOption[]) => void;
  /** The only customers to pick from, all of them at hand; null to search every customer on the server. */
  own: readonly CustomerOption[] | null;
  describedBy?: string;
  invalid: boolean;
  disabled?: boolean;
}

/** Some customers, picked by search. */
export function GrantableCustomerPicker({
  value,
  onChange,
  own,
  describedBy,
  invalid,
  disabled,
}: GrantableCustomerPickerProps) {
  const [search, setSearch] = useState('');
  const query = useDebounce(search, CUSTOMER_SEARCH_DEBOUNCE_MS).trim();
  const found = useOrganizationOptions(query, own === null);
  const matches = own?.filter(({ label }) => label.toLowerCase().includes(search.trim().toLowerCase()));
  const options = matches ?? found.options.map(({ value: id, label }) => ({ value: id, label }));

  const pick = (ids: string[]) => {
    const known = new Map([...value, ...options].map(option => [option.value, option]));
    onChange(ids.map(id => known.get(id) ?? { value: id, label: 'Customer' }));
  };

  return (
    <Autocomplete
      multiple
      wrapTags
      aria-label="Selected customers"
      aria-describedby={describedBy}
      placeholder="Select Customers"
      options={options}
      selectedOptions={value}
      value={value.map(option => option.value)}
      onChange={pick}
      onSearchChange={setSearch}
      loading={own === null && found.isLoading}
      noOptionsText="No customers found"
      invalid={invalid}
      disabled={disabled}
    />
  );
}
