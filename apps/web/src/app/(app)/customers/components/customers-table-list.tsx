'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  BuildingsIcon,
  GraphMixSquareIcon,
  IdCardIcon,
  ShieldCheckIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPagerVariables, UseCursorPagerReturn } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useEffect } from 'react';
import { graphql, readInlineData } from 'react-relay';
import type { customersTableList_organization$key } from '@/__generated__/customersTableList_organization.graphql';
import type {
  OrganizationFilterInput,
  OrganizationSortInput,
  customersTableListQuery as CustomersTableListQueryType,
} from '@/__generated__/customersTableListQuery.graphql';
import { EmptyState, NO_ITEMS, onboardingGuideButton, oneLineEmptyState, useRetryKey } from '@/app/components/shared';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { useStoreAndNetworkQuery } from '@/app/hooks/use-store-and-network-query';
import { toInstant } from '@/lib/graphql-scalars';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { type CustomerRow, type CustomersDateFilter, CustomersTableBody } from './customers-table-columns';

/** One page of the customers list; the table's loading form draws this many rows. */
export const CUSTOMERS_PAGE_SIZE = 20;

/**
 * One page of customers per request, its cursor in the URL (`cursor`; no `@connection`: a cursor from a link must read
 * exactly its page). `organizations` pages back on the server (`last` / `before` return the page before the cursor),
 * so the query takes all four page arguments; the pager sets the pair it uses and leaves the other null. The device
 * counts are not here: the DEVICES column reads its own tenant-wide map (`useCustomerDeviceCounts`).
 */
const customersTableListQuery = graphql`
  query customersTableListQuery(
    $filter: OrganizationFilterInput
    $search: String
    $orderBy: OrganizationSortInput
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    organizations(
      filter: $filter
      search: $search
      orderBy: $orderBy
      first: $first
      after: $after
      last: $last
      before: $before
    ) {
      filteredCount
      edges {
        node {
          ...customersTableList_organization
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

/** What a row of the customers list draws: the name, the contact's email, the logo, the users and the last activity. */
const customersTableListOrganizationFragment = graphql`
  fragment customersTableList_organization on Organization @inline {
    id
    organizationId
    name
    numberOfEmployees
    lastActivityAt
    updatedAt
    createdAt
    contactInformation {
      contacts {
        email
      }
    }
    image {
      imageUrl
      hash
    }
  }
`;

/**
 * The row a customer of the list maps to. The last activity falls back to the record's own times, as the raw read did
 * (`mapOrganizationNode`); the email is the primary (first) contact's.
 */
function toCustomerRow(ref: customersTableList_organization$key): CustomerRow {
  const node = readInlineData(customersTableListOrganizationFragment, ref);
  return {
    id: node.id,
    organizationId: node.organizationId,
    name: node.name,
    contact: { email: node.contactInformation?.contacts[0]?.email ?? '' },
    numberOfEmployees: node.numberOfEmployees ?? 0,
    lastActivity: node.lastActivityAt || node.updatedAt || node.createdAt || toInstant(new Date()),
    imageUrl: node.image?.imageUrl ?? null,
    imageHash: node.image?.hash ?? null,
  };
}

/** What the list's query reads besides the search and the page: the tab's status, the date range and the sort. */
export interface CustomersQuery {
  filter: OrganizationFilterInput;
  orderBy: OrganizationSortInput;
}

interface CustomersTableListProps {
  /** Deferred: they feed the query. */
  query: CustomersQuery;
  search: string;
  /** A last-activity range is applied: an empty answer is a filter's miss, not "no customers yet". */
  hasDateRange: boolean;
  /** A refetch is in flight and the rows on screen are the previous result. */
  isPending: boolean;
  /** The list's position in the URL: footer props, the stale check, the cursor drop. */
  pager: UseCursorPagerReturn;
  /** Deferred: the page variables to spread into the query (they lag the URL while the next page is read). */
  pageVariables: CursorPagerVariables;
  stickyHeaderOffset: string;
  dateFilter: CustomersDateFilter;
  /** No customer at all (not a search or date miss): the shell drops its toolbar and accents Add Customer. */
  onEmptyChange: (isEmpty: boolean) => void;
}

/**
 * The customers list, with its own boundary: in its scope the reader draws the table's loading form. A cursor the
 * server refuses (`organizations` answers an undecodable one with an error) drops to the first page
 * (`StaleCursorBoundary`); any other error goes up to the page's `ContentErrorBoundary` unchanged.
 */
export function CustomersTableList(props: CustomersTableListProps) {
  return (
    <StaleCursorBoundary cursor={readCursor(props.pageVariables)} onStaleCursor={props.pager.dropCursor}>
      <CustomersTableListLoading {...props} />
    </StaleCursorBoundary>
  );
}

/** The rows' loading boundary, the whole output of its own component (the loading standard). */
function CustomersTableListLoading(props: CustomersTableListProps) {
  return (
    <LoadingSuspense label="Loading customers">
      <CustomersTableListReader {...props} />
    </LoadingSuspense>
  );
}

function CustomersTableListReader(props: CustomersTableListProps) {
  // A top-level page: its auto-refresh interval has no prefix, as its other params.
  const controls = useLoadingPagedTable(undefined);
  // In a loading scope (its boundary's fallback, or the page's table flag still out) it draws one page of loading rows
  // and runs no read; the pager is drawn, waiting.
  if (useLoadingScope()) {
    return (
      <CustomersTableBody
        customers={NO_ITEMS}
        isLoading
        pageSize={CUSTOMERS_PAGE_SIZE}
        stickyHeaderOffset={props.stickyHeaderOffset}
        dateFilter={props.dateFilter}
        {...controls}
      />
    );
  }
  return <CustomersTableContent {...props} />;
}

function CustomersTableContent({
  query,
  search,
  hasDateRange,
  isPending,
  pager,
  pageVariables,
  stickyHeaderOffset,
  dateFilter,
  onEmptyChange,
}: CustomersTableListProps) {
  const retryKey = useRetryKey();
  // A create, an edit, an archive or a restore (REST, on another page) marks the list changed: the page is read again.
  const changed = useListRefreshEpoch('customers');
  const variables = { ...query, search: search || null, ...pageVariables };
  const data = useStoreAndNetworkQuery<CustomersTableListQueryType>(customersTableListQuery, variables, {
    fetchKey: `${retryKey}:${changed}`,
  });
  const refetch = useRefetchPage<CustomersTableListQueryType>(customersTableListQuery, variables);
  const { edges, pageInfo, filteredCount } = data.organizations;
  // A top-level page: its auto-refresh interval has no prefix, as its other params.
  const paged = usePagedTable({ pager, pageInfo, rowCount: edges.length, refetch, isPending });
  const customers = edges.map(({ node }) => toCustomerRow(node));

  // An empty LATER page (a cursor about to be dropped) keeps the table and its pager, so First stays reachable.
  const showEmptyState = !search && !hasDateRange && !isPending && pager.isFirstPage && customers.length === 0;
  useEffect(() => {
    onEmptyChange(showEmptyState);
  }, [showEmptyState, onEmptyChange]);

  if (showEmptyState) {
    return (
      <EmptyState
        icon={<IdCardIcon />}
        title="No Customers yet"
        description="Companies whose devices, tickets, and users you manage will be displayed here."
        actions={[
          { icon: <BuildingsIcon />, label: 'Group devices and users by client' },
          { icon: <GraphMixSquareIcon />, label: 'Track tickets, SLAs, and activity per Customer' },
          { icon: <ShieldCheckIcon />, label: 'Monitor security posture per Customer' },
        ]}
        {...onboardingGuideButton('customers')}
      />
    );
  }

  return (
    <CustomersTableBody
      customers={customers}
      emptyState={oneLineEmptyState('No customers found. Try adjusting your search or filters.')}
      pageSize={CUSTOMERS_PAGE_SIZE}
      stickyHeaderOffset={stickyHeaderOffset}
      dateFilter={dateFilter}
      totalCount={filteredCount}
      isPending={isPending}
      pager={paged.pager}
      refresh={paged.refresh}
    />
  );
}
