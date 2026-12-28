'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { LoadingWhen, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { osUpdatesListQuery as OsUpdatesListQueryType } from '@/__generated__/osUpdatesListQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { useRevealHeld, useRevealPart } from '@/app/components/shared/reveal-together';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import type { SoftwareListFrameRenderProps } from '../../shared/software-list-frame';
import { RevealErrorBoundary } from '../shared/reveal-error-boundary';
import { OsUpdatesFilterModal } from './os-updates-filter-modal';
import { NO_OS_UPDATES_FILTER_OPTIONS, toOsUpdatesFilterOptions } from './os-updates-filter-options';
import { osUpdatesListVariables } from './os-updates-list-variables';
import { OsUpdatesTable } from './os-updates-table';

/**
 * The tenant's OS updates (Windows only for now), newest release first unless the AGE header says otherwise, with the
 * funnels' options for the same narrowing. One page at a time, its cursor in the URL.
 */
const osUpdatesListQuery = graphql`
  query osUpdatesListQuery(
    $filter: OsUpdateFilterInput
    $optionsFilter: OsUpdateFilterInput
    $sort: SortInput
    $first: Int
    $after: String
  ) {
    osUpdates(filter: $filter, sort: $sort, first: $first, after: $after) {
      edges {
        node {
          ...osUpdatesTable_osUpdate
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
    total: osUpdateFilters(filter: $filter) {
      filteredCount
    }
    options: osUpdateFilters(filter: $optionsFilter) {
      ...osUpdatesFilterOptions_filters
    }
  }
`;

/** The list's part of the page's `RevealTogether`: its rows show with the auto-update line and the versions in one step. */
const OS_UPDATES_REVEAL = 'os-updates';

interface OsUpdatesListProps {
  /** The list frame's state: search, funnels, sort, pager. */
  list: SoftwareListFrameRenderProps;
  /** The page's customers; empty = every customer. */
  organizationIds: readonly string[];
}

/** The OS updates list with its own boundaries: a failed read leaves the rest of the page in place, a stale cursor in the URL drops back to
 * the first page. */
export function OsUpdatesList(props: OsUpdatesListProps) {
  const variables = osUpdatesListVariables(props.list, props.organizationIds);
  return (
    <RevealErrorBoundary
      revealId={OS_UPDATES_REVEAL}
      message="Couldn't load the OS updates."
      resetKey={JSON.stringify(variables)}
    >
      <StaleCursorBoundary cursor={readCursor(props.list.pageVariables)} onStaleCursor={props.list.pager.dropCursor}>
        <OsUpdatesListLoading {...props} />
      </StaleCursorBoundary>
    </RevealErrorBoundary>
  );
}

/** The rows' loading boundary, the whole output of its own component, under the stale-cursor boundary above. */
function OsUpdatesListLoading(props: OsUpdatesListProps) {
  return (
    <LoadingSuspense label="Loading OS updates">
      <OsUpdatesListReader {...props} />
    </LoadingSuspense>
  );
}

function OsUpdatesListReader(props: OsUpdatesListProps) {
  const controls = useLoadingPagedTable(props.list.paramPrefix);
  if (useLoadingScope()) {
    return (
      <OsUpdatesTable
        rows={null}
        totalCount={0}
        filterOptions={NO_OS_UPDATES_FILTER_OPTIONS}
        list={props.list}
        customersPicked={props.organizationIds.length > 0}
        paged={controls}
      />
    );
  }
  return <OsUpdatesListQuery {...props} />;
}

function OsUpdatesListQuery({ list, organizationIds }: OsUpdatesListProps) {
  const retryKey = useRetryKey();
  const variables = osUpdatesListVariables(list, organizationIds);
  const data = useLazyLoadQuery<OsUpdatesListQueryType>(osUpdatesListQuery, variables, {
    fetchPolicy: 'store-or-network',
    fetchKey: retryKey,
  });
  const refetch = useRefetchPage<OsUpdatesListQueryType>(osUpdatesListQuery, variables);
  const rows = data.osUpdates.edges.map(edge => edge.node);
  const paged = usePagedTable({
    pager: list.pager,
    pageInfo: data.osUpdates.pageInfo,
    rowCount: rows.length,
    prefix: list.paramPrefix,
    refetch,
    isPending: list.isPending,
  });
  useRevealPart(OS_UPDATES_REVEAL, true);
  const held = useRevealHeld();

  const filterOptions = held ? NO_OS_UPDATES_FILTER_OPTIONS : toOsUpdatesFilterOptions(data.options);

  // Held = the loading form, in a loading scope: its placeholder rows carry no fragment, so a cell reads none.
  return (
    <>
      <LoadingWhen loading={held}>
        <OsUpdatesTable
          rows={rows}
          totalCount={data.total.filteredCount}
          filterOptions={filterOptions}
          list={list}
          customersPicked={organizationIds.length > 0}
          paged={paged}
        />
      </LoadingWhen>
      <OsUpdatesFilterModal options={filterOptions} list={list} />
    </>
  );
}
