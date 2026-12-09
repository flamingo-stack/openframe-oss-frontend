'use client';

import { Filter02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, TagSearchInput } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { AUDIT_SEARCH_PLACEHOLDER, type AuditChip } from '../lib/audit-filters';

interface AuditLogToolbarProps {
  /** The chips in the box: Time (none at the default window), then each narrowed funnel. */
  chips: AuditChip[];
  searchInput: string;
  onSearchChange: (value: string) => void;
  onChipRemove: (value: AuditChip['value']) => void;
  onClearAll: () => void;
  /** Something to clear: a search, a tick, or a time other than the default. */
  canClear: boolean;
  /** The narrow layout's filter sheet (the column funnels are in the header from `content-md`). */
  onOpenFilters: () => void;
  /** The Time filter (`AuditTimeSelect`), after the search. */
  timeFilter: ReactNode;
  /** The page's gate is not answered yet. */
  disabled: boolean;
}

/**
 * Above the audit table: the one search box with the filter chips and Clear All, the filter sheet's button on a narrow
 * layout, and the Time filter.
 */
export function AuditLogToolbar({
  chips,
  searchInput,
  onSearchChange,
  onChipRemove,
  onClearAll,
  canClear,
  onOpenFilters,
  timeFilter,
  disabled,
}: AuditLogToolbarProps) {
  return (
    <div className="flex flex-col gap-[var(--spacing-system-xs)] content-md:flex-row content-md:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-[var(--spacing-system-xs)]">
        <TagSearchInput<AuditChip['value']>
          className="min-w-0 flex-1"
          tags={chips}
          searchValue={searchInput}
          onSearchChange={onSearchChange}
          onTagRemove={onChipRemove}
          onClearAll={onClearAll}
          showClearAll={canClear}
          placeholder={AUDIT_SEARCH_PLACEHOLDER}
          addMorePlaceholder={AUDIT_SEARCH_PLACEHOLDER}
          disabled={disabled}
        />
        <Button
          variant="outline"
          size="icon"
          className="shrink-0 content-md:hidden"
          onClick={onOpenFilters}
          aria-label="Open filters"
          disabled={disabled}
          leftIcon={<Filter02Icon className="text-ods-text-primary" />}
        />
      </div>
      <div className="flex flex-col gap-[var(--spacing-system-xs)] content-md:flex-row content-md:items-center">
        {timeFilter}
      </div>
    </div>
  );
}
