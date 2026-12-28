'use client';

import { Filter02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Autocomplete, type AutocompleteOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { useOrganizationOptions } from '../hooks/use-ticket-options';
import { renderAvatarOption } from './avatar-autocomplete';

interface OrganizationFilterProps {
  value: string[];
  onChange: (value: string[]) => void;
  /** The names of picked customers the list has not shown, restored from a link. */
  selectedOptions?: AutocompleteOption[];
  /** Most customers that can be picked at once, for a consumer whose API caps the list. */
  maxItems?: number;
  /** Locks the picker, for a form that is loading or saving. */
  disabled?: boolean;
  /** What no customer means here. */
  placeholder?: string;
  /** Why the picked customers cannot be saved, for a form. */
  error?: string;
  className?: string;
}

const renderOption = renderAvatarOption('square');

export function OrganizationFilter({
  value,
  onChange,
  selectedOptions,
  maxItems,
  disabled,
  placeholder = 'Show All Customers',
  error,
  className,
}: OrganizationFilterProps) {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const { options, isLoading } = useOrganizationOptions(debouncedSearch);

  return (
    <Autocomplete
      multiple
      options={options}
      value={value}
      selectedOptions={selectedOptions}
      onChange={onChange}
      // Server search: a pick keeps its name after the search moves on.
      onSearchChange={setSearch}
      placeholder={placeholder}
      loading={isLoading}
      maxItems={maxItems}
      disabled={disabled}
      error={error}
      invalid={!!error}
      startAdornment={<Filter02Icon className="size-6 text-ods-text-secondary" />}
      renderOption={renderOption}
      className={className}
    />
  );
}
