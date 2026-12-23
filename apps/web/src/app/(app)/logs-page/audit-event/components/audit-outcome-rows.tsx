'use client';

import { Button, TabSelector } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';
import {
  AUDIT_CHAIN_MORE_PAGE_SIZE,
  type AuditChainOutcomeCounts,
  type AuditChainTab,
  auditChainTabs,
} from '../../audit/lib/audit-chain';

interface AuditOutcomeRowsProps {
  counts: AuditChainOutcomeCounts;
  tab: AuditChainTab;
  /** The tab whose rows are drawn: the one before, dimmed, until the next answer. */
  shownTab: AuditChainTab;
  onTabChange: (tab: AuditChainTab) => void;
  /** The rest of the tab's rows: how many are left, and the read of the next ones. */
  more: { hasNext: boolean; left: number; isLoading: boolean; load: (count: number) => void };
  /** The rows, or the line that says there are none. */
  children: ReactNode;
}

/**
 * Event rows by outcome (brief 5.4): the tabs All / Success / Failure / Refused with their counts, the tab's rows,
 * "Show more · N left" adding twenty. A level of the chain and a session's events are both drawn by it.
 */
export function AuditOutcomeRows({ counts, tab, shownTab, onTabChange, more, children }: AuditOutcomeRowsProps) {
  const isPending = tab !== shownTab;
  return (
    <>
      <TabSelector
        value={tab}
        onValueChange={value => onTabChange(value as AuditChainTab)}
        items={auditChainTabs(counts)}
        variant="secondary"
        scrollable
      />
      <div className={cn('flex flex-col', isPending && 'opacity-60')} aria-busy={isPending || undefined}>
        {children}
      </div>
      {more.hasNext && (
        <div>
          <Button
            variant="link"
            size="compact"
            onClick={() => more.load(AUDIT_CHAIN_MORE_PAGE_SIZE)}
            loading={more.isLoading}
            disabled={more.isLoading}
          >
            {more.left > 0 ? `Show more · ${more.left} left` : 'Show more'}
          </Button>
        </div>
      )}
    </>
  );
}

/** A tab with no rows. */
export function AuditNoRows({ children }: { children: ReactNode }) {
  return (
    <p className="px-[var(--spacing-system-s)] py-[var(--spacing-system-xs)] text-ods-text-secondary text-h6">
      {children}
    </p>
  );
}
