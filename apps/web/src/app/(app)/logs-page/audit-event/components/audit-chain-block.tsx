'use client';

import { Button, TabSelector } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { type ReactNode, useDeferredValue, useState } from 'react';
import { graphql, useLazyLoadQuery, usePaginationFragment } from 'react-relay';
import type { auditChainBlock_rows$key } from '@/__generated__/auditChainBlock_rows.graphql';
import type { auditChainBlockQuery as BlockQueryType } from '@/__generated__/auditChainBlockQuery.graphql';
import type { auditChainBlockRowsPaginationQuery as BlockRowsPaginationQueryType } from '@/__generated__/auditChainBlockRowsPaginationQuery.graphql';
import { useRetryKey } from '@/app/components/shared/content-error-boundary';
import {
  AUDIT_CHAIN_BLOCK_PAGE_SIZE,
  AUDIT_CHAIN_MORE_PAGE_SIZE,
  type AuditChainRow,
  type AuditChainTab,
  auditChainBlockCaption,
  auditChainBlockRows,
  auditChainOutcomeCounts,
  auditChainRowsLeft,
  auditChainTabOutcomes,
  auditChainTabs,
  auditChainSharedAction,
  auditChainTargetColumn,
} from '../../audit/lib/audit-chain';
import { AuditChainBlockHeader } from './audit-chain-block-header';
import { AuditChainBlockRow } from './audit-chain-block-row';
import { readAuditChainEvent } from './audit-chain-fields';
import type { ChainContext } from './audit-chain-row-frame';

/** A level of two or more rows: its outcome counts, and the tab's first page, oldest first. */
const auditChainBlockQuery = graphql`
  query auditChainBlockQuery($parentEventId: ID!, $outcomes: [AuditOutcome!], $first: Int!) {
    auditEventFilters(filter: { parentEventId: $parentEventId }) {
      filteredCount
      outcomes {
        value
        count
      }
    }
    ...auditChainBlock_rows @arguments(parentEventId: $parentEventId, outcomes: $outcomes, first: $first)
  }
`;

const blockRowsFragment = graphql`
  fragment auditChainBlock_rows on Query
  @refetchable(queryName: "auditChainBlockRowsPaginationQuery")
  @argumentDefinitions(
    parentEventId: { type: "ID!" }
    outcomes: { type: "[AuditOutcome!]" }
    first: { type: "Int", defaultValue: 5 }
    after: { type: "String" }
  ) {
    auditEvents(
      filter: { parentEventId: $parentEventId, outcomes: $outcomes }
      direction: ASC
      first: $first
      after: $after
    ) @connection(key: "auditChainBlock_auditEvents") {
      edges {
        node {
          ...auditChainFields_event
        }
      }
    }
  }
`;

interface AuditChainBlockProps {
  parent: AuditChainRow;
  /** The child of `parent` on the path to the open event, if it is one of these rows. */
  pathRow: AuditChainRow | null;
  context: ChainContext;
  /** The level under the path's row, expanded in place. */
  pathLevel: (row: AuditChainRow) => ReactNode;
}

/**
 * A level of two or more rows (brief 5.4): "N child events · 5 shown", tabs All / Success / Failure / Refused with
 * counts, the rows oldest first, "Show more · N left" adding twenty. The row on the path is expanded in place, and
 * pinned after the page while the page does not hold it. A tab change keeps the rows on screen until the next answer.
 */
export function AuditChainBlock({ parent, pathRow, context, pathLevel }: AuditChainBlockProps) {
  const [tab, setTab] = useState<AuditChainTab>('ALL');
  const shownTab = useDeferredValue(tab);
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<BlockQueryType>(
    auditChainBlockQuery,
    { parentEventId: parent.eventId, outcomes: auditChainTabOutcomes(shownTab), first: AUDIT_CHAIN_BLOCK_PAGE_SIZE },
    { fetchPolicy: 'store-or-network', fetchKey: retryKey },
  );
  const {
    data: page,
    loadNext,
    hasNext,
    isLoadingNext,
  } = usePaginationFragment<BlockRowsPaginationQueryType, auditChainBlock_rows$key>(blockRowsFragment, data);
  const loaded = page.auditEvents.edges.map(edge => readAuditChainEvent(edge.node));
  const facets = data.auditEventFilters;
  const counts = auditChainOutcomeCounts(
    facets.filteredCount,
    facets.outcomes.map(({ value, count }) => ({ value, count })),
  );
  const rows = auditChainBlockRows(loaded, pathRow);
  const column = auditChainTargetColumn(rows.map(entry => entry.row));
  const sharedAction = auditChainSharedAction(rows.map(entry => entry.row));
  const left = auditChainRowsLeft(counts, shownTab, loaded.length);

  return (
    <div className="flex flex-col gap-[var(--spacing-system-xs)] py-[var(--spacing-system-xs)]">
      <div className="flex flex-wrap items-baseline justify-between gap-[var(--spacing-system-xs)]">
        <h4 className="min-w-0 truncate text-ods-text-primary text-h4">{sharedAction ?? 'Child events'}</h4>
        <span className="text-ods-text-secondary text-h6">
          {auditChainBlockCaption(parent.childCount, rows.length)}
        </span>
      </div>
      <TabSelector
        value={tab}
        onValueChange={value => setTab(value as AuditChainTab)}
        items={auditChainTabs(counts)}
        variant="secondary"
        scrollable
      />
      <div className={cn('flex flex-col', tab !== shownTab && 'opacity-60')} aria-busy={tab !== shownTab || undefined}>
        <AuditChainBlockHeader column={column} showAction={sharedAction === null} />
        {rows.length === 0 ? (
          <p className="px-[var(--spacing-system-s)] py-[var(--spacing-system-xs)] text-ods-text-secondary text-h6">
            No child events with this outcome.
          </p>
        ) : (
          <ol className="flex flex-col">
            {rows.map(({ row, pinned }) => (
              <li
                key={row.eventId}
                className={cn(
                  'flex flex-col',
                  pinned && 'mt-[var(--spacing-system-xxs)] border-t border-dashed border-ods-border',
                )}
              >
                <AuditChainBlockRow row={row} pinned={pinned} context={context} showAction={sharedAction === null} />
                {row.eventId === pathRow?.eventId && pathLevel(row)}
              </li>
            ))}
          </ol>
        )}
      </div>
      {hasNext && (
        <div>
          <Button
            variant="link"
            size="compact"
            onClick={() => loadNext(AUDIT_CHAIN_MORE_PAGE_SIZE)}
            loading={isLoadingNext}
            disabled={isLoadingNext}
          >
            {left > 0 ? `Show more · ${left} left` : 'Show more'}
          </Button>
        </div>
      )}
    </div>
  );
}
