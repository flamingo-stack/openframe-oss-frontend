'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';

/** All notes or the rule candidates: beside the search where there is room (`narrow` off), a row of its own where not. */
export function MemoryCandidateFilter({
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
