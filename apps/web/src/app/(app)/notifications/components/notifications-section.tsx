'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { SearchIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Input,
  LoadingWhen,
  type PageActionButton,
  PageLayout,
  TagSearchInput,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { UseCursorPagerReturn } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useEffect, useMemo, useState } from 'react';
import { graphql, readInlineData } from 'react-relay';
import type { notificationFields_notification$key } from '@/__generated__/notificationFields_notification.graphql';
import type {
  notificationsSectionQuery as NotificationsSectionQueryType,
  notificationsSectionQuery$variables as NotificationsSectionQueryVariables,
} from '@/__generated__/notificationsSectionQuery.graphql';
import { NO_ITEMS, useRetryKey } from '@/app/components/shared';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { usePagedTable } from '@/app/hooks/use-paged-table';
import { useStickyToolbar } from '@/app/hooks/use-sticky-toolbar';
import { useStoreAndNetworkQuery } from '@/app/hooks/use-store-and-network-query';
import { useGridTableProps } from '@/app/hooks/use-table-layout';
import { NotificationReadStatus } from '@/generated/schema-enums';
import { notificationFieldsFragment } from '@/graphql/notifications/notification-fields';
import {
  isReadStatus,
  mapNotificationNode,
  parseCreatedAt,
  stripNotificationMarkup,
} from '@/graphql/notifications/notifications-helpers';
import type { NotificationRow } from './notifications-columns';
import { SectionTableView, sectionLoadingLabel, tableStorageKey } from './notifications-table-view';

/**
 * One page of the active tab's notifications per request, its cursor in the URL. No `@connection`: a cursor from a
 * link must read exactly its page, and the page no longer shares a record with the drawer's unread list (the drawer
 * keeps its own `NotificationsList_notifications` connection and its live inserts). The list pages back on the server
 * (`last` / `before`), so the query takes all four page arguments; the pager sets the pair it uses and leaves the
 * other null. `filter.read` is the tab (New = unread, History = read), with the entity scope beside it.
 */
export const notificationsSectionQuery = graphql`
  query notificationsSectionQuery(
    $filter: NotificationFilterInput
    $search: String
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    notifications(filter: $filter, search: $search, first: $first, after: $after, last: $last, before: $before) {
      filteredCount
      edges {
        node {
          # The shared row selection (notification-fields.ts), the drawer's too.
          ...notificationFields_notification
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

/** The one entity the list is narrowed to: a chip in the search box, removed to list everything again. */
export interface NotificationsScope {
  label: string;
  onClear: () => void;
}

const SCOPE_TAG = 'entity';

/**
 * The page the section reads, as the tab that owns it hands it down: the query variables (deferred: they lag the URL
 * while the next page is read, so the page on screen stays, dimmed), the URL's pager, and the silent refetch.
 */
export interface NotificationsPageList {
  variables: NotificationsSectionQueryVariables;
  pager: UseCursorPagerReturn;
  /** The rows on screen are the previous variables' (a deferred read is in flight). */
  isPending: boolean;
  /** Re-read the page on screen (`useRefetchPage`). */
  refetch: () => Promise<unknown>;
}

interface NotificationsSectionProps {
  title: string;
  list: NotificationsPageList;
  searchValue: string;
  onSearchChange: (value: string) => void;
  scope?: NotificationsScope;
  actions?: PageActionButton[];
  rowVariant: 'unread' | 'read';
  onMarkRead?: (id: string) => void;
  onDelete?: (id: string) => void;
}

export function NotificationsSection({
  title,
  list,
  searchValue,
  onSearchChange,
  scope,
  actions,
  rowVariant,
  onMarkRead,
  onDelete,
}: NotificationsSectionProps) {
  // `null` until the list answers: the search stays drawn while it loads, the header actions wait for rows.
  const [isEmpty, setIsEmpty] = useState<boolean | null>(null);
  const { toolbarRef, containerStyle, stickyHeaderOffset } = useStickyToolbar();

  return (
    <PageLayout
      title={title}
      // Until the list answers the actions are drawn in their loading form; a list with no rows drops them.
      actions={isEmpty === true ? undefined : actions}
      loadingActions={isEmpty === null}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      <div className="flex flex-col" style={containerStyle}>
        {/* Genuinely no notifications (no active search) → the rich empty state stands alone;
            the search input is hidden per the empty-state convention. A search that matched
            nothing keeps the input so the query can be adjusted, and so does a scope: its chip
            is the way back to every notification. */}
        {!(isEmpty === true && !searchValue.trim() && !scope) && (
          <div
            ref={toolbarRef}
            className="sticky top-0 z-20 -mx-[var(--spacing-system-l)] -mt-[var(--spacing-system-l)] flex items-center bg-ods-bg p-[var(--spacing-system-l)]"
          >
            {scope ? (
              // The box takes `className`, its wrapper does not: the wrapper is what has to fill the row.
              <div className="min-w-0 flex-1">
                <TagSearchInput
                  tags={[{ label: scope.label, value: SCOPE_TAG }]}
                  searchValue={searchValue}
                  onSearchChange={onSearchChange}
                  onTagRemove={scope.onClear}
                  onClearAll={() => {
                    scope.onClear();
                    onSearchChange('');
                  }}
                  placeholder="Search for Notification"
                  addMorePlaceholder="Search for Notification"
                />
              </div>
            ) : (
              <Input
                userValue
                placeholder="Search for Notification"
                value={searchValue}
                onChange={e => onSearchChange(e.target.value)}
                className="flex-1"
                startAdornment={<SearchIcon />}
              />
            )}
          </div>
        )}

        <SectionTable
          list={list}
          rowVariant={rowVariant}
          searchValue={searchValue}
          onMarkRead={onMarkRead}
          onDelete={onDelete}
          onEmptyChange={setIsEmpty}
          stickyHeaderOffset={stickyHeaderOffset}
        />
      </div>
    </PageLayout>
  );
}

interface SectionTableProps {
  list: NotificationsPageList;
  rowVariant: 'unread' | 'read';
  searchValue: string;
  onMarkRead?: (id: string) => void;
  onDelete?: (id: string) => void;
  onEmptyChange: (isEmpty: boolean) => void;
  stickyHeaderOffset: string;
}

/**
 * The section's table. A cursor the server refuses drops to the first page (`StaleCursorBoundary`, inside the page's
 * `ContentErrorBoundary`); any other error goes up unchanged, so Retry keeps the cursor.
 */
function SectionTable(props: SectionTableProps) {
  return (
    <StaleCursorBoundary cursor={readCursor(props.list.variables)} onStaleCursor={props.list.pager.dropCursor}>
      <SectionTableLoadingBoundary {...props} />
    </StaleCursorBoundary>
  );
}

/** The rows' loading boundary, the whole output of its own component: in its scope the reader draws its loading form,
 * the table and the note under it two children of the page's column as once read (`contents`). */
function SectionTableLoadingBoundary(props: SectionTableProps) {
  return (
    <LoadingSuspense label={sectionLoadingLabel(props.rowVariant)} className="contents">
      <SectionTableReader {...props} />
    </LoadingSuspense>
  );
}

function SectionTableReader(props: SectionTableProps) {
  // The table before its query answers: in a loading scope (its boundary's fallback, or an outer loading state) the
  // same table with placeholder rows and the pager drawn waiting, reading nothing.
  const loadingTable = (
    <SectionTableLoading rowVariant={props.rowVariant} stickyHeaderOffset={props.stickyHeaderOffset} />
  );
  const scoped = useLoadingScope();
  // While the table flag is read the table draws its loading state too (and reads nothing): it never draws one layout
  // and swaps to the other.
  const { loading: flagLoading } = useGridTableProps(tableStorageKey(props.rowVariant));
  if (scoped) return loadingTable;
  if (flagLoading) return <LoadingWhen loading>{loadingTable}</LoadingWhen>;
  return <SectionTableLive {...props} />;
}

/** The section's query: reads one page of notifications and hands the rows and the pager to `SectionTableView`. */
function SectionTableLive({
  list,
  rowVariant,
  searchValue,
  onMarkRead,
  onDelete,
  onEmptyChange,
  stickyHeaderOffset,
}: SectionTableProps) {
  const retryKey = useRetryKey();
  const queryData = useStoreAndNetworkQuery<NotificationsSectionQueryType>(notificationsSectionQuery, list.variables, {
    fetchKey: retryKey,
  });
  const { edges, pageInfo, filteredCount } = queryData.notifications;
  // No auto-refresh on this page: the live bridge re-reads it (`useNotificationsPageRefresh`).
  const paged = usePagedTable({
    pager: list.pager,
    pageInfo,
    rowCount: edges.length,
    refetch: list.refetch,
    autoRefresh: false,
    isPending: list.isPending,
  });

  const rows = useMemo<NotificationRow[]>(
    () =>
      edges.map(edge => {
        // Read once: the table's own columns take the raw fields (markup-stripped,
        // same as the drawer tiles), the sub-row and actions take the mapped notification.
        const node = readInlineData<notificationFields_notification$key>(notificationFieldsFragment, edge.node);
        return {
          id: node.id,
          title: stripNotificationMarkup(node.title),
          description: node.description == null ? null : stripNotificationMarkup(node.description),
          createdAt: parseCreatedAt(node.createdAt),
          read: isReadStatus(node.status),
          archived: node.status === NotificationReadStatus.ARCHIVED,
          notification: mapNotificationNode(node),
        };
      }),
    [edges],
  );

  // An empty LATER page (a cursor about to be dropped) is not an empty list: the header actions and the search stay.
  const isEmpty = rows.length === 0 && list.pager.isFirstPage;
  useEffect(() => {
    onEmptyChange(isEmpty);
  }, [isEmpty, onEmptyChange]);

  return (
    <SectionTableView
      rows={rows}
      rowVariant={rowVariant}
      searchValue={searchValue}
      onMarkRead={onMarkRead}
      onDelete={onDelete}
      pager={paged.pager}
      totalCount={filteredCount}
      isPending={list.isPending}
      stickyHeaderOffset={stickyHeaderOffset}
    />
  );
}

/** The section's query not answered yet: the same table with no rows, drawn in the caller's loading scope. */
function SectionTableLoading({
  rowVariant,
  stickyHeaderOffset,
}: {
  rowVariant: 'unread' | 'read';
  stickyHeaderOffset: string;
}) {
  return (
    <SectionTableView
      rows={NO_ITEMS}
      rowVariant={rowVariant}
      searchValue=""
      pager={null}
      stickyHeaderOffset={stickyHeaderOffset}
    />
  );
}
