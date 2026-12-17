'use client';

import { Autocomplete } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type PersonOption, usePersonOptions } from './use-person-options';

interface RequesterPickerProps {
  /** The ticket's customer: the picker searches its people. Null searches everyone (a ticket with no customer, A7). */
  organizationId: string | null;
  /** The person picked, with the label it was picked by: kept when a search moves it off the list. */
  value: PersonOption | null;
  onChange: (person: PersonOption | null) => void;
  label?: string;
  error?: string;
  disabled?: boolean;
}

/** One of the people of the ticket's customer, searched by name, address or alias (prototype tab 9, Requester). */
export function RequesterPicker({
  organizationId,
  value,
  onChange,
  label = 'Requester',
  error,
  disabled,
}: RequesterPickerProps) {
  const people = usePersonOptions(organizationId, { enabled: true });
  return (
    <Autocomplete
      label={label}
      labelVariant="large"
      options={people.options}
      selectedOptions={value ? [value] : undefined}
      value={value?.value ?? null}
      onChange={next => onChange(people.options.find(option => option.value === next) ?? (next ? value : null))}
      onSearchChange={people.onSearchChange}
      placeholder={organizationId ? 'Search people at this customer' : 'Search people'}
      noOptionsText={people.error ?? (organizationId ? 'Nobody at this customer matches.' : 'Nobody matches.')}
      loading={people.isLoading}
      disabled={disabled}
      showClearAll
      error={error}
      invalid={!!error}
    />
  );
}
