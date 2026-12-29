'use client';

import { Filter02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Autocomplete } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useAssigneeFilterOptions } from '../hooks/use-assignee-filter-options';
import type { AvatarOption } from '../hooks/use-ticket-options';
import { UNASSIGNED } from '../utils/ticket-filter-input';
import { renderAvatarOption } from './avatar-autocomplete';
import { UnassignedAvatar } from './unassigned-avatar';

interface AssigneeFilterProps {
  value: string[];
  onChange: (value: string[]) => void;
  className?: string;
}

const renderOption = renderAvatarOption('round', option => (option.value === UNASSIGNED ? <UnassignedAvatar /> : null));
const renderTag = (option: AvatarOption) => option.rowLabel ?? option.label;

export function AssigneeFilter({ value, onChange, className }: AssigneeFilterProps) {
  const { options, isLoading, onSearchChange, selectedOptions, noOptionsText } = useAssigneeFilterOptions({
    selectedIds: value,
  });

  return (
    <Autocomplete
      multiple
      options={options}
      selectedOptions={selectedOptions}
      noOptionsText={noOptionsText}
      value={value}
      onChange={onChange}
      placeholder="Show All Employees"
      onInputChange={onSearchChange}
      loading={isLoading}
      disableClientFilter
      startAdornment={<Filter02Icon className="size-6 text-ods-text-secondary" />}
      renderOption={renderOption}
      renderTag={renderTag}
      className={className}
    />
  );
}
