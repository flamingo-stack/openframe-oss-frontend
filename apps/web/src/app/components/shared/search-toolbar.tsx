'use client';

import { SearchIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { DataTable, Input } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';

interface SearchToolbarProps {
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  /** The list is not there to search yet — the bar draws as it will, locked. */
  disabled?: boolean;
  /** Before the input, e.g. the switch between a page's lists. The bar then wraps: the actions go under where they don't fit. */
  leading?: ReactNode;
  /** Beside the input, e.g. the phone's filter button (the column funnels are hidden below `content-md`). */
  actions?: ReactNode;
}

/**
 * The search bar pinned above a table: the toolbar of the `DataTable.Frame` it sits in (a direct child of the frame),
 * so the table's column header pins flush under it.
 */
export function SearchToolbar({
  placeholder,
  value,
  onChange,
  maxLength,
  disabled,
  leading,
  actions,
}: SearchToolbarProps) {
  return (
    <DataTable.Frame.Toolbar
      className={cn(
        '-mx-[var(--spacing-system-l)] -mt-[var(--spacing-system-l)] flex items-center gap-[var(--spacing-system-m)] p-[var(--spacing-system-l)]',
        leading && 'flex-wrap',
      )}
    >
      {leading}
      <Input
        placeholder={placeholder}
        value={value}
        maxLength={maxLength}
        onChange={e => onChange(e.target.value)}
        disabled={disabled}
        // min-w-0: the search gives way to the actions on a phone instead of pushing the last one off the edge.
        className={cn('min-w-0', leading ? 'grow basis-40' : 'flex-1')}
        startAdornment={<SearchIcon className="h-4 w-4 content-md:h-6 content-md:w-6" />}
      />
      {actions}
    </DataTable.Frame.Toolbar>
  );
}
