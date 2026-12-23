'use client';

import { UsersIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useId, useState } from 'react';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { DuplicatePairCard } from './duplicate-pair-card';
import { type DuplicatePair, duplicatesCountLabel } from './possible-duplicate-pair';
import { useDismissDuplicate } from './use-dismiss-duplicate';

export const POSSIBLE_DUPLICATES_TITLE = 'Possibly the same person';
export const REVIEW_DUPLICATES_LABEL = 'Review Them';
export const HIDE_DUPLICATES_LABEL = 'Hide';

interface PossibleDuplicatesBlockProps {
  /** The `@connection` the pairs are read from: Not the Same Person takes a pair out of it. */
  connectionId: string;
  totalCount: number;
  pairs: readonly DuplicatePair[];
  hasMore: boolean;
  loadingMore: boolean;
  onShowMore: () => void;
}

/**
 * The block above a customer's Users list: the count of possible duplicates, and Review Them opening the pairs in
 * place, each with Not the Same Person, then Show More while the API has more.
 */
export function PossibleDuplicatesBlock({
  connectionId,
  totalCount,
  pairs,
  hasMore,
  loadingMore,
  onShowMore,
}: PossibleDuplicatesBlockProps) {
  const [open, setOpen] = useState(false);
  const { dismiss, dismissingId } = useDismissDuplicate(connectionId);
  // Not the Same Person and Join write the people (Manage on Cloud tenants, RBAC); the pairs stay readable without it.
  const manage = usePermissionRequirement('CLOUD_TENANTS_MANAGE');
  const titleId = useId();
  const listId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-[var(--spacing-system-s)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-s)] content-md:p-[var(--spacing-system-m)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-[var(--spacing-system-s)]">
        <div className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
          <UsersIcon size={24} className="shrink-0 text-ods-text-secondary" />
          <div className="flex min-w-0 flex-col">
            <h3 id={titleId} className="text-ods-text-primary text-h4">
              {POSSIBLE_DUPLICATES_TITLE}
            </h3>
            <p className="text-ods-text-secondary text-h6">{duplicatesCountLabel(totalCount)}</p>
          </div>
        </div>
        <Button variant="outline" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>
          {open ? HIDE_DUPLICATES_LABEL : REVIEW_DUPLICATES_LABEL}
        </Button>
      </div>
      {open && (
        <div id={listId} className="flex flex-col gap-[var(--spacing-system-s)]">
          <ul className="flex flex-col gap-[var(--spacing-system-s)]">
            {pairs.map(pair => (
              <li key={pair.id}>
                <DuplicatePairCard
                  pair={pair}
                  dismissing={dismissingId === pair.id}
                  onDismiss={() => dismiss(pair)}
                  requires={manage}
                />
              </li>
            ))}
          </ul>
          {hasMore && (
            <Button variant="outline" className="self-start" loading={loadingMore} onClick={onShowMore}>
              Show More
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
