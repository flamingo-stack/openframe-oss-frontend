'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  type AutoRefreshControlProps,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  type CursorPagerFooterProps,
  type CursorPagerVariables,
  useCursorPager,
  type UseCursorPagerReturn,
} from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo, useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { heldEmailsTableQuery as HeldEmailsTableQueryType } from '@/__generated__/heldEmailsTableQuery.graphql';
import { singleColumnFilter } from '@/app/(app)/software/components/shared/column-filters';
import { NO_ITEMS, oneLineEmptyState, useRetryKey } from '@/app/components/shared';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { forwardPage } from '@/app/hooks/forward-page';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { HeldEmailReason } from '@/generated/schema-enums';
import { knownValues } from '@/lib/exhaustive-map';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { HELD_EMAIL_COLUMNS, heldEmailColumns } from './held-email-columns';
import { discardHeldEmailWarning, getHeldEmailRowId, type HeldEmailRow, toHeldEmailRow } from './held-email-row';
import { ReleaseHeldEmailDialog } from './release-held-email-dialog';
import { useHeldEmailActions } from './use-held-email-actions';

export const HELD_EMAILS_PAGE_SIZE = 20;

/**
 * One page of held emails per request, newest first (contract part D, `heldEmails`: only rows still HELD and not past
 * their 30 days), its cursor in the URL (no `@connection`: a cursor from a link must read exactly its page). Forward
 * only (`first` / `after`), as the other email-to-ticket lists.
 */
const heldEmailsTableQuery = graphql`
  query heldEmailsTableQuery($mailboxId: ID, $search: String, $reason: HeldEmailReason, $first: Int!, $after: String) {
    heldEmails(mailboxId: $mailboxId, search: $search, reason: $reason, first: $first, after: $after) {
      filteredCount
      edges {
        node {
          ...heldEmailRow_email
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
  }
`;

export interface HeldEmailsQuery {
  /** One mailbox's held emails; null: every mailbox's. */
  mailboxId: string | null;
  /** The URL's search (the workspace's list only). */
  search: string;
  /** The STATUS funnel, as the URL holds it (one reason at most). */
  reasons: readonly string[];
}

interface HeldEmailsTableProps extends HeldEmailsQuery {
  onReasonsChange: (next: string[]) => void;
  /** The pager's URL prefix on a page that has other lists (a mailbox's details page); none on a page of its own. */
  prefix?: string;
  /** The workspace's list: the MAILBOX column, and a no-match line that names the search. */
  withMailbox?: boolean;
  stickyHeaderOffset?: string;
}

interface HeldEmailsPageProps extends HeldEmailsTableProps {
  pager: UseCursorPagerReturn;
  /** Deferred: they feed the query. */
  query: HeldEmailsQuery;
  pageVariables: CursorPagerVariables;
  isPending: boolean;
}

/**
 * Tickets on Hold (Figma settings 6236-119813, service desk 9288-47241): the emails that reached a mailbox and did not
 * become tickets, one page at a time (First · Prev · Next), each with Discard and Create Ticket.
 */
export function HeldEmailsTable(props: HeldEmailsTableProps) {
  const { mailboxId, search, reasons, prefix } = props;
  const pager = useCursorPager({
    prefix,
    pageSize: HELD_EMAILS_PAGE_SIZE,
    ...PAGED_LISTS.heldEmails,
    resetOn: JSON.stringify([mailboxId, search, reasons]),
  });
  // Memoized for its identity, not for speed: `useDeferredQuery` tells a pending refetch by comparing references.
  const filters = useMemo(() => ({ mailboxId, reasons }), [mailboxId, reasons]);
  const { deferredFilters, deferredSearch, deferredPage, isPending } = useDeferredQuery(
    filters,
    search,
    pager.variables,
  );
  return (
    <StaleCursorBoundary cursor={readCursor(deferredPage)} onStaleCursor={pager.dropCursor}>
      <HeldEmailsLoading
        {...props}
        pager={pager}
        query={{ ...deferredFilters, search: deferredSearch }}
        pageVariables={deferredPage}
        isPending={isPending}
      />
    </StaleCursorBoundary>
  );
}

/** The rows' loading boundary, the whole output of its own component (the loading standard). */
function HeldEmailsLoading(props: HeldEmailsPageProps) {
  return (
    <LoadingSuspense label="Loading held emails">
      <HeldEmailsReader {...props} />
    </LoadingSuspense>
  );
}

function HeldEmailsReader(props: HeldEmailsPageProps) {
  // The loaded table's row above the rows: the pager waiting and the auto-refresh picker.
  const controls = useLoadingPagedTable(props.prefix);
  if (useLoadingScope()) {
    return <HeldEmailsRows {...props} page={{ rows: NO_ITEMS, totalCount: 0, ...controls }} />;
  }
  return <HeldEmailsQueryReader {...props} />;
}

function HeldEmailsQueryReader(props: HeldEmailsPageProps) {
  const { query, pager, pageVariables, isPending, prefix } = props;
  const retryKey = useRetryKey();
  // A discard or a release, here or on the other Tickets on Hold list, marks the queue changed: the page is read again.
  const changed = useListRefreshEpoch('heldEmails');
  const [reason = null] = knownValues(HeldEmailReason, query.reasons);
  const variables = {
    mailboxId: query.mailboxId,
    search: query.search || null,
    reason,
    ...forwardPage(pageVariables, HELD_EMAILS_PAGE_SIZE),
  };
  const queryData = useLazyLoadQuery<HeldEmailsTableQueryType>(heldEmailsTableQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${changed}`,
  });
  const refetch = useRefetchPage<HeldEmailsTableQueryType>(heldEmailsTableQuery, variables);
  const { edges, pageInfo, filteredCount } = queryData.heldEmails;
  const paged = usePagedTable({ pager, pageInfo, rowCount: edges.length, prefix, refetch, isPending });
  return (
    <HeldEmailsRows
      {...props}
      page={{
        rows: edges.map(({ node }) => toHeldEmailRow(node)),
        totalCount: filteredCount,
        pager: paged.pager,
        refresh: paged.refresh,
      }}
    />
  );
}

interface HeldEmailsRowsProps extends HeldEmailsPageProps {
  page: {
    rows: readonly HeldEmailRow[];
    totalCount: number;
    pager: CursorPagerFooterProps | null;
    refresh: AutoRefreshControlProps | null;
  };
}

/** Why a search or the funnel found nothing, or that nothing is held at all. */
function emptyMessage(search: string, filtered: boolean): string {
  if (search && filtered) return `No held emails match "${search}" and the selected status.`;
  if (search) return `No held emails found matching "${search}".`;
  if (filtered) return 'No held emails match the selected status.';
  return 'No emails are waiting for review.';
}

function HeldEmailsRows({
  page: { rows, totalCount, pager, refresh },
  query,
  reasons,
  onReasonsChange,
  withMailbox = false,
  stickyHeaderOffset,
  isPending,
}: HeldEmailsRowsProps) {
  const loading = useLoadingScope();
  const tableGrid = useTableGrid(withMailbox ? 'email-to-ticket-held-emails' : 'email-to-ticket-mailbox-held-emails');
  const actions = useHeldEmailActions();
  // Discarding an email and making a ticket of it are ticket changes (`discardHeldEmail`, `releaseHeldEmail`): Tickets
  // Manage (RBAC), drawn disabled with the reason without it.
  const manageTickets = usePermissionRequirement('TICKETS_MANAGE');
  const [discarding, setDiscarding] = useState<HeldEmailRow | null>(null);
  const [releasing, setReleasing] = useState<HeldEmailRow | null>(null);
  const { columnFilters, onColumnFiltersChange } = singleColumnFilter(HELD_EMAIL_COLUMNS.status.id, reasons, next =>
    // The API filters by one reason (contract part D): the funnel holds one pick (`single`).
    onReasonsChange(next.slice(0, 1)),
  );
  const table = useDataTable<HeldEmailRow>({
    data: loading ? loadingPlaceholderRows<HeldEmailRow>(HELD_EMAILS_PAGE_SIZE) : (rows as HeldEmailRow[]),
    columns: heldEmailColumns({
      layout: tableGrid.layout,
      withMailbox,
      onDiscard: setDiscarding,
      onRelease: setReleasing,
      requires: manageTickets,
    }),
    getRowId: getHeldEmailRowId,
    enableSorting: false,
    state: { columnFilters },
    onColumnFiltersChange,
  });

  return (
    <>
      <LiveTable
        {...tableGrid}
        table={table}
        pageSize={HELD_EMAILS_PAGE_SIZE}
        loadingCells={loading}
        stickyHeader={stickyHeaderOffset !== undefined}
        stickyHeaderOffset={stickyHeaderOffset}
        itemName="result"
        totalCount={totalCount}
        isPending={isPending}
        emptyState={oneLineEmptyState(emptyMessage(query.search, query.reasons.length > 0))}
        pager={pager}
        refresh={refresh}
      />
      <ConfirmDialog
        open={!!discarding}
        onOpenChange={open => !open && setDiscarding(null)}
        title="Discard email"
        description={discarding ? discardHeldEmailWarning(discarding) : ''}
        confirmLabel="Discard"
        isPending={actions.discarding}
        onConfirm={async () => {
          if (!discarding) return;
          await actions.discard(discarding.id);
          setDiscarding(null);
        }}
      />
      <ReleaseHeldEmailDialog
        email={releasing}
        onClose={() => setReleasing(null)}
        onRelease={actions.release}
        releasing={actions.releasing}
      />
    </>
  );
}
