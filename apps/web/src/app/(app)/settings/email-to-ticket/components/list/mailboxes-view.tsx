'use client';

import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { LoadingWhen, PageLayout } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { CURSOR_PAGER_KEYS, useApiParams, useCursorPager } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo, useState } from 'react';
import { SearchToolbar } from '@/app/components/shared/search-toolbar';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useSafeBack } from '@/app/hooks/use-safe-back';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { useStickyToolbar } from '@/app/hooks/use-sticky-toolbar';
import { MailboxReceivingState, SortDirection } from '@/generated/schema-enums';
import { knownValues } from '@/lib/exhaustive-map';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { routes } from '@/lib/routes';
import { HeldEmailsNotice } from '../held/held-emails-notice';
import { EMAIL_TO_TICKET_TITLE } from '../shared/email-to-ticket-parents';
import { MAILBOXES_PAGE_SIZE, type MailboxesFilter, type MailboxesSort } from './mailboxes-rows';
import { MailboxesTable } from './mailboxes-table';

/** The only sort the API takes (contract part A, `mailboxes`): the 30-day ticket counter. */
const TICKETS_SORT_FIELD = 'ticketsCreated';

function toFilter(statuses: readonly string[]): MailboxesFilter {
  const receivingStates = knownValues(MailboxReceivingState, statuses);
  return receivingStates.length > 0 ? { receivingStates } : null;
}

function toSort(direction: 'asc' | 'desc' | null): MailboxesSort {
  if (!direction) return null;
  return { field: TICKETS_SORT_FIELD, direction: direction === 'desc' ? SortDirection.DESC : SortDirection.ASC };
}

/**
 * `/settings/email-to-ticket` (Figma 4527-132165): the workspace's active mailboxes. Owns the URL state (search, the
 * STATUS funnel, the TICKETS sort, the pager's cursor) and the sticky toolbar; the rows suspend below it. One page per
 * request with First · Prev · Next (forward only on the server: Prev pages back through history). A top-level page,
 * so no prefix; a change to the search, the funnel or the sort drops the cursor in the SAME URL write (one history
 * entry on page 2+, so Back returns to the old view).
 * Over the list, while any email is held: "{n} emails are waiting for review" with Review (`HeldEmailsNotice`).
 *
 * RBAC: mailboxes belong to Tickets, as the held emails do. The area's layout asks for its View; connecting one needs
 * its Manage.
 */
export function MailboxesView({ loading = false }: { loading?: boolean }) {
  const handleBack = useSafeBack(routes.settings.root());
  const manageMailboxes = usePermissionRequirement('TICKETS_MANAGE');
  const { params, setParam } = useApiParams(
    {
      search: { type: 'string', default: '' },
      status: { type: 'array', default: [] },
      ticketsSort: { type: 'string', default: '' },
    },
    { resetKeys: CURSOR_PAGER_KEYS, resetHistory: 'push' },
  );
  const pager = useCursorPager({
    pageSize: MAILBOXES_PAGE_SIZE,
    ...PAGED_LISTS.mailboxes,
    resetOn: JSON.stringify(params),
  });
  const { search: searchInput, setSearch: setSearchInput } = useSearchParam(
    params.search,
    value => setParam('search', value),
    300,
  );
  const [isEmpty, setIsEmpty] = useState(false);
  const { toolbarRef, containerStyle, stickyHeaderOffset } = useStickyToolbar();

  const ticketsSort = params.ticketsSort === 'asc' || params.ticketsSort === 'desc' ? params.ticketsSort : null;
  // Memoized for its identity, not for speed: `useDeferredQuery` tells a pending refetch by comparing references.
  const query = useMemo(
    () => ({ filter: toFilter(params.status), sort: toSort(ticketsSort) }),
    [params.status, ticketsSort],
  );
  // The query reads the search from the URL, not the box's debounced value: the URL write that carries a new search
  // drops the cursor in the same navigation, so the two never meet in one request.
  const { deferredFilters, deferredSearch, deferredPage, isPending } = useDeferredQuery(
    query,
    params.search,
    pager.variables,
  );

  return (
    <PageLayout
      title={EMAIL_TO_TICKET_TITLE}
      subtitle="Emails to these addresses become tickets. Replies go back from the same address."
      backButton={{ label: 'Back to Settings', onClick: handleBack }}
      actions={[
        {
          label: 'Connect mailbox',
          variant: 'outline',
          href: routes.settings.emailToTicket.new(),
          icon: <PlusCircleIcon className="h-5 w-5 text-ods-text-secondary" />,
          requires: manageMailboxes,
        },
      ]}
      actionsVariant="icon-buttons"
    >
      <HeldEmailsNotice className="pb-[var(--spacing-system-l)]" />
      <TableLayoutScope fill>
        <div className="flex flex-col" style={containerStyle}>
          {!isEmpty && (
            <SearchToolbar
              toolbarRef={toolbarRef}
              placeholder="Search for Mailbox"
              value={searchInput}
              onChange={setSearchInput}
              disabled={loading}
            />
          )}
          {/* The flag's own window draws the table in a loading scope: it draws its loading rows and does not fetch. */}
          <LoadingWhen loading={loading}>
            <MailboxesTable
              filter={deferredFilters.filter}
              sort={deferredFilters.sort}
              debouncedSearch={deferredSearch}
              statusSelection={params.status}
              onStatusSelectionChange={next => setParam('status', next)}
              ticketsSort={ticketsSort}
              // Most tickets first on the first click: the busiest mailbox is the one asked about.
              onToggleTicketsSort={() => setParam('ticketsSort', ticketsSort === 'desc' ? 'asc' : 'desc')}
              isPending={isPending}
              onEmptyChange={setIsEmpty}
              stickyHeaderOffset={stickyHeaderOffset}
              pager={pager}
              pageVariables={deferredPage}
            />
          </LoadingWhen>
        </div>
      </TableLayoutScope>
    </PageLayout>
  );
}
