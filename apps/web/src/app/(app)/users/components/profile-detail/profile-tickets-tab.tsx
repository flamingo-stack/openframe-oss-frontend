'use client';

import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ColumnDef,
  LoadingWhen,
  PageError,
  SearchInput,
  useDataTable,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { graphql, useFragment } from 'react-relay';
import type { profileTicketsTab_profile$key } from '@/__generated__/profileTicketsTab_profile.graphql';
import { oneLineEmptyState } from '@/app/components/shared/empty-state';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { ResponsiveActionButton } from '@/app/components/shared/responsive-action-button';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useStickyToolbar } from '@/app/hooks/use-sticky-toolbar';
import { useUserStatusMap } from '@/app/hooks/use-user-status-map';
import { rawIdOfType } from '@/lib/relay-id';
import { routes, type TicketPrefill } from '@/lib/routes';
import { CustomerTabHeader } from '../../../customers/components/details-tabs/customer-tab-header';
import {
  getTicketOpenColumn,
  getTicketTableColumns,
  ticketRowHref,
} from '../../../tickets/components/ticket-table-columns';
import { TICKETS_PAGE_SIZE, useTicketsQuery } from '../../../tickets/hooks/use-tickets-query';
import { useTicketsTabParams } from '../../../tickets/hooks/use-tickets-tab-params';
import { useRequesterColumn, withRequesterColumn } from '../../../tickets/requester/use-requester-column';
import type { Dialog } from '../../../tickets/types/dialog.types';

const profileTicketsTabFragment = graphql`
  fragment profileTicketsTab_profile on Profile {
    id
    displayName
    customers {
      organizationId
      name
    }
  }
`;

/**
 * What New Ticket for this person starts with: the person, and their customer when they are at exactly one (the ticket
 * takes its customer from its device otherwise).
 */
export function newTicketPrefill(person: {
  id: string;
  displayName: string;
  customers: ReadonlyArray<{ organizationId: string; name: string }>;
}): TicketPrefill {
  const [only] = person.customers.length === 1 ? person.customers : [];
  return {
    requesterId: rawIdOfType('Profile', person.id),
    requesterName: person.displayName,
    organizationId: only?.organizationId,
    organizationName: only?.name,
  };
}

/**
 * The person's tickets (17tkuw6e7w3, F32; prototype tab 2, Tickets): every open ticket they raised, by
 * `TicketFilterInput.requesterIds` (a folded id's tickets too, A23), with New Ticket for this person. Archived tickets
 * stay on the archive, as on a customer's Tickets tab.
 */
export function ProfileTicketsTab({ profile: profileKey }: { profile: profileTicketsTab_profile$key }) {
  const profile = useFragment(profileTicketsTabFragment, profileKey);
  const router = useRouter();
  const personId = rawIdOfType('Profile', profile.id);
  // The search and the page live in the URL under the tab's prefix (`ticketsSearch`, `ticketsCursor`, …).
  const { search, setSearch, querySearch, pager, prefix } = useTicketsTabParams();
  const { toolbarRef, containerStyle, stickyHeaderOffset } = useStickyToolbar();
  const tableGrid = useTableGrid('profile-tickets');

  const {
    dialogs: tickets,
    filteredCount,
    isLoading,
    isPending,
    error,
    refetch,
    pager: pagerFooter,
    refresh,
  } = useTicketsQuery({
    archived: false,
    search: querySearch,
    requesterIds: [personId],
    pager,
    prefix,
  });

  const { isUserDeleted } = useUserStatusMap(tickets.map(ticket => ticket.assignedTo));
  const requesterColumn = useRequesterColumn(tickets);
  const columns = useMemo<ColumnDef<Dialog>[]>(
    () => [
      ...withRequesterColumn(getTicketTableColumns({ isArchived: false, isUserDeleted }), requesterColumn),
      getTicketOpenColumn(),
    ],
    [isUserDeleted, requesterColumn],
  );

  const loadingRows = useMemo(
    () => (isLoading ? loadingPlaceholderRows<Dialog>(TICKETS_PAGE_SIZE) : null),
    [isLoading],
  );
  const table = useDataTable<Dialog>({
    data: loadingRows ?? tickets,
    columns,
    getRowId: (row: Dialog) => String(row.id),
    enableSorting: false,
  });

  if (error) {
    // Retry reads the same page: a failed read keeps the cursor.
    return <PageError message={error} onRetry={() => void refetch()} />;
  }

  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]" style={containerStyle}>
      <CustomerTabHeader
        title="Tickets"
        rightActions={
          <ResponsiveActionButton
            label={`New Ticket for ${profile.displayName}`}
            icon={<PlusCircleIcon className="h-5 w-5 text-ods-text-secondary" />}
            onClick={() => router.push(routes.tickets.new(newTicketPrefill(profile)))}
          />
        }
      />

      <div
        ref={toolbarRef}
        className="sticky top-0 z-20 -my-[var(--spacing-system-l)] bg-ods-bg py-[var(--spacing-system-l)]"
      >
        <SearchInput value={search} onChange={setSearch} placeholder="Search for Tickets" showDropdown={false} />
      </div>

      <LoadingWhen loading={isLoading}>
        <LiveTable
          {...tableGrid}
          table={table}
          pageSize={TICKETS_PAGE_SIZE}
          isPending={isPending}
          stickyHeaderOffset={stickyHeaderOffset}
          itemName="ticket"
          totalCount={filteredCount}
          emptyState={oneLineEmptyState(`${profile.displayName} has raised no open tickets.`)}
          rowHref={ticketRowHref}
          pager={isLoading ? null : pagerFooter}
          refresh={refresh}
          loadingCells={isLoading}
        />
      </LoadingWhen>
    </div>
  );
}
