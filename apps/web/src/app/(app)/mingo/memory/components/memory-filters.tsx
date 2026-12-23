'use client';

import {
  Autocomplete,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  TabSelector,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useState } from 'react';
import { useOrganizationOptions } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { type MingoMemoryTab, TAB_IDS } from '@/lib/routes';
import type { MemoryScopeKind } from '../api/memory-api';
import { PICKABLE_SCOPES, scopeLabel } from '../utils/memory-presentation';

const LISTS: { id: MingoMemoryTab; label: string }[] = [
  { id: 'rules', label: 'Rules' },
  { id: 'notes', label: 'Notes' },
  { id: 'forgotten', label: 'Forgotten' },
];

export const ALL_LAYERS = 'all';

export function knownTab(value: string): MingoMemoryTab {
  return TAB_IDS.mingoMemory.find(tab => tab === value) ?? 'rules';
}

export function knownLayer(value: string): MemoryScopeKind | null {
  return PICKABLE_SCOPES.find(scope => scope === value) ?? null;
}

/**
 * Rules · Notes · Forgotten: which list the table shows. A switch beside the search (the prototype's), not a tab bar.
 * The accent moves at once: with the segments' own color transition the old and the new one are both half lit for 200ms,
 * which reads as a flicker. The value is the click's (`pendingParams`), not the URL's, which lands a transition later.
 */
export function MemoryListSwitch({
  value,
  onChange,
  className,
}: {
  value: MingoMemoryTab;
  onChange: (value: MingoMemoryTab) => void;
  className?: string;
}) {
  return (
    <TabSelector
      value={value}
      onValueChange={next => onChange(knownTab(next))}
      items={LISTS}
      className={cn('[&_button]:transition-none', className)}
    />
  );
}

/** All notes or the rule candidates: beside the search where there is room (`narrow` off), a row of its own where not. */
export function CandidateFilter({
  narrow,
  selected,
  onChange,
}: {
  narrow: boolean;
  selected: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <Select value={selected ? 'only' : 'all'} onValueChange={value => onChange(value === 'only' ? 'only' : '')}>
      <SelectTrigger className={cn('bg-ods-card', narrow ? 'w-full' : 'w-40 shrink-0')} aria-label="Rule candidates">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All notes</SelectItem>
        <SelectItem value="only">Candidate rules</SelectItem>
      </SelectContent>
    </Select>
  );
}

/** The layer and the customer filters: beside the search where there is room (`narrow` off), under it where not. */
export function MemoryFilters({
  narrow,
  layer,
  customer,
  onChange,
  enabled,
}: {
  narrow: boolean;
  layer: MemoryScopeKind | null;
  customer: string;
  onChange: (params: { layer?: string; customer?: string }) => void;
  enabled: boolean;
}) {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const { options, isLoading } = useOrganizationOptions(debouncedSearch, enabled);
  return (
    <>
      <Select value={layer ?? ALL_LAYERS} onValueChange={value => onChange({ layer: value })}>
        <SelectTrigger className={cn('bg-ods-card', narrow ? 'min-w-0 flex-1' : 'w-40 shrink-0')} aria-label="Layer">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_LAYERS}>All layers</SelectItem>
          {PICKABLE_SCOPES.map(scope => (
            <SelectItem key={scope} value={scope}>
              {scopeLabel(scope)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className={narrow ? 'min-w-0 flex-1' : 'w-52 shrink-0'}>
        <Autocomplete
          options={options}
          value={customer || null}
          // A customer narrows the list to the facts that name it: the layer follows.
          onChange={value => onChange({ customer: value ?? '', ...(value ? { layer: 'CUSTOMER' } : {}) })}
          onInputChange={setSearch}
          disableClientFilter
          loading={isLoading}
          placeholder="Every customer"
          className="w-full"
        />
      </div>
    </>
  );
}
