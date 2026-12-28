'use client';

import { TabSelector } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { MingoMemoryTab } from '@/lib/routes';
import { knownTab } from '../utils/memory-params';

const LISTS: { id: MingoMemoryTab; label: string }[] = [
  { id: 'rules', label: 'Rules' },
  { id: 'notes', label: 'Notes' },
  { id: 'forgotten', label: 'Forgotten' },
];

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
