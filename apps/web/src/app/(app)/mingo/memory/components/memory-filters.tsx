'use client';

import {
  Autocomplete,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useState } from 'react';
import { useOrganizationOptions } from '@/app/(app)/tickets/hooks/use-ticket-options';
import type { MemoryScopeKind } from '../api/memory-api';
import { ALL_LAYERS } from '../utils/memory-params';
import { PICKABLE_SCOPES, scopeLabel } from '../utils/memory-presentation';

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
