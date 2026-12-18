'use client';

import { Autocomplete } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { useProfileCustomers } from '@/app/(app)/monitoring/profiles/use-profile-customers';
import { useOrganizationOptions } from '@/app/(app)/tickets/hooks/use-ticket-options';

/** The most customers one fact may name; the picker's list shows the first 50 matches of a search. */
export const MAX_MEMORY_CUSTOMERS = 50;

interface MemoryCustomersPickerProps {
  /** Raw organization ids. */
  value: readonly string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  invalid?: boolean;
  error?: string;
}

/**
 * The customers a fact names (the "Customers" layer): one or several, searched as the ticket form searches them. A
 * picked customer no search has shown yet is named by its own lookup.
 */
export function MemoryCustomersPicker({ value, onChange, disabled, invalid, error }: MemoryCustomersPickerProps) {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const { options, isLoading } = useOrganizationOptions(debouncedSearch);
  const { options: picked } = useProfileCustomers(value);
  const selectedOptions = value.map(
    id =>
      options.find(option => option.value === id) ??
      picked.find(option => option.value === id) ?? { value: id, label: 'Customer' },
  );

  return (
    <Autocomplete
      multiple
      label="Customers"
      labelVariant="large"
      options={options}
      selectedOptions={selectedOptions}
      value={[...value]}
      onChange={onChange}
      onInputChange={setSearch}
      disableClientFilter
      loading={isLoading}
      maxItems={MAX_MEMORY_CUSTOMERS}
      placeholder="Pick one customer or several"
      disabled={disabled}
      invalid={invalid}
      error={error}
    />
  );
}
