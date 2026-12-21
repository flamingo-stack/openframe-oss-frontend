'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { Filter02Icon, SearchIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Button,
  FilterModal,
  Input,
  PageLayout,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  CURSOR_PAGER_KEYS,
  type CursorPagerVariables,
  useApiParams,
  useCursorPager,
} from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { incidentGroupsTableAffectedQuery as AffectedGroupsQueryType } from '@/__generated__/incidentGroupsTableAffectedQuery.graphql';
import type {
  incidentGroupsTableQuery as GroupsQueryType,
  InsightGroupFilter,
  InsightGroupSortInput,
} from '@/__generated__/incidentGroupsTableQuery.graphql';
import { LiveTable } from '@/app/components/shared/live-table';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { TableLayoutScope, useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useLoadingPagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { InsightAffectedType, InsightSeverity, InsightStatus, InsightType } from '@/generated/schema-enums';
import { knownValues } from '@/lib/exhaustive-map';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { type IncidentsTab, routes } from '@/lib/routes';
import { INCIDENT_TAB_VIEWS } from '../components/incidents-tabs';
import { useIncidentAffected } from '../hooks/use-incidents-gate';
import { useInsightsFetchKey } from '../hooks/use-insights-fetch-key';
import { INCIDENT_STATUS_LABELS } from '../utils/incident-labels';
import { incidentSettingsAction } from './incident-group-menu-items';
import { loadingGroupColumns } from './incident-groups-columns';
import {
  enumOptions,
  fromFilterGroups,
  GROUP_LIST_PARAMS,
  groupFilterSheetGroups,
  MAX_GROUP_SEARCH_LENGTH,
} from './incident-groups-filters';
import { INCIDENT_GROUP_TAB_VIEWS } from './incident-groups-tab-views';
import {
  GROUPS_PAGE_SIZE,
  GROUPS_TABLE_KEY,
  GroupsTableView,
  type GroupsTableViewProps,
} from './incident-groups-table-view';
import { toIncidentGroupRow } from './insight-group-row-fields';
import { useIncidentGroupCustomers } from './use-incident-group-customers';

/**
 * One page of incidents, its cursor in the URL. The API has no facets and no count for groups: the funnels offer every
 * value the enum has, and the range shows no total.
 */
const incidentGroupsTableQuery = graphql`
  query incidentGroupsTableQuery(
    $filter: InsightGroupFilter!
    $sort: InsightGroupSortInput!
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    insightGroups(filter: $filter, sort: $sort, first: $first, after: $after, last: $last, before: $before) {
      edges {
        node {
          ...insightGroupRowFields_insightGroup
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

interface IncidentGroupsTableProps {
  tab: IncidentsTab;
  /**
   * `incident-groups` has not answered, so the page may still be the per-finding list. The loading form then draws only
   * what both lists have: no Settings button, no Detected column, and a bar where their titles differ.
   */
  unanswered: boolean;
}

/**
 * {@link incidentGroupsTableQuery} with what each incident affects and the search: only while `incident-affected` is
 * on. A backend before them refuses the whole document, so they are never in the one above.
 */
const incidentGroupsTableAffectedQuery = graphql`
  query incidentGroupsTableAffectedQuery(
    $filter: InsightGroupFilter!
    $sort: InsightGroupSortInput!
    $search: String
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    insightGroups(
      filter: $filter
      sort: $sort
      search: $search
      first: $first
      after: $after
      last: $last
      before: $before
    ) {
      edges {
        node {
          ...insightGroupRowFields_insightGroup
          ...insightGroupRowFields_affected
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

/**
 * One tab of the grouped Incidents page: one row per incident (a problem at a customer, however many devices have it),
 * narrowed by category, severity and status, ordered by when it was detected. With `incident-affected` it also names
 * what each incident affects, filters by its type and customer, and searches.
 */
export function IncidentGroupsTable({ tab, unanswered }: IncidentGroupsTableProps) {
  const { title } = INCIDENT_GROUP_TAB_VIEWS[tab];
  const router = useRouter();
  return (
    <PageLayout
      title={title}
      loading={unanswered && title !== INCIDENT_TAB_VIEWS[tab].title}
      actions={unanswered ? undefined : [incidentSettingsAction(() => router.push(routes.incidents.settings))]}
      actionsVariant="icon-buttons"
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      <TableLayoutScope fill>
        <IncidentGroupsList tab={tab} unanswered={unanswered} />
      </TableLayoutScope>
    </PageLayout>
  );
}

function IncidentGroupsList({ tab, unanswered }: IncidentGroupsTableProps) {
  const view = INCIDENT_GROUP_TAB_VIEWS[tab];
  const affected = useIncidentAffected();
  const { params, setParams } = useApiParams(GROUP_LIST_PARAMS, {
    resetKeys: CURSOR_PAGER_KEYS,
    resetHistory: 'push',
  });
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  // Off, the list reads none of what `incident-affected` adds, whatever the URL says: it looks and asks as before.
  const search = affected ? params.search.slice(0, MAX_GROUP_SEARCH_LENGTH) : '';
  const { search: searchInput, setSearch: setSearchInput } = useSearchParam(search, value =>
    setParams({ search: value }),
  );
  const ascending = params.sortDir === 'asc';
  const { type, severity, status, affectedType, organizationId } = params;
  const pager = useCursorPager({
    pageSize: GROUPS_PAGE_SIZE,
    ...PAGED_LISTS.insightGroups,
    resetOn: JSON.stringify({ type, severity, status, affectedType, organizationId, search, ascending, affected }),
  });
  // URL params are untyped strings: only real enum members reach the query and the funnels, and a status only when
  // the tab lists it.
  const { query, filters } = useMemo(() => {
    const types = knownValues(InsightType, type);
    const severities = knownValues(InsightSeverity, severity);
    const statuses =
      view.statuses.length > 1 ? knownValues(InsightStatus, status).filter(value => view.statuses.includes(value)) : [];
    const affectedTypes = affected ? knownValues(InsightAffectedType, affectedType) : [];
    const organizationIds = affected ? organizationId : [];
    const filter: InsightGroupFilter = {
      statuses: statuses.length > 0 ? statuses : [...view.statuses],
      ...(types.length > 0 && { types }),
      ...(severities.length > 0 && { severities }),
      ...(affectedTypes.length > 0 && { affectedTypes }),
      ...(organizationIds.length > 0 && { organizationIds }),
    };
    const sort: InsightGroupSortInput = { field: 'DETECTED_AT', direction: ascending ? 'ASC' : 'DESC' };
    return {
      query: { filter, sort },
      filters: {
        type: types,
        severity: severities,
        status: statuses,
        affectedType: affectedTypes,
        organizationId: organizationIds,
      },
    };
  }, [type, severity, status, affectedType, organizationId, affected, ascending, view.statuses]);
  const { deferredFilters, deferredSearch, deferredPage, isPending } = useDeferredQuery(query, search, pager.variables);
  const statusOptions = enumOptions(view.statuses, INCIDENT_STATUS_LABELS);
  const customerOptions = useIncidentGroupCustomers(view.statuses, affected);

  const mobileFilterButton = (
    <Button
      variant="outline"
      size="icon"
      className="content-md:hidden"
      onClick={() => setMobileFilterOpen(true)}
      aria-label="Open filters"
      leftIcon={<Filter02Icon className="text-ods-text-primary" />}
    />
  );

  return (
    <div className="flex flex-col">
      {affected ? (
        <div className="flex gap-[var(--spacing-system-xs)] pb-[var(--spacing-system-s)]">
          <Input
            userValue
            placeholder="Search for Incidents"
            value={searchInput}
            maxLength={MAX_GROUP_SEARCH_LENGTH}
            onChange={e => setSearchInput(e.target.value)}
            startAdornment={<SearchIcon className="size-4 content-md:size-6" />}
          />
          {mobileFilterButton}
        </div>
      ) : (
        <div className="flex justify-end pb-[var(--spacing-system-s)] content-md:hidden">{mobileFilterButton}</div>
      )}
      <StaleCursorBoundary cursor={readCursor(deferredPage)} onStaleCursor={pager.dropCursor}>
        <GroupsTableLoading
          tab={tab}
          unanswered={unanswered}
          affected={affected}
          query={{ ...deferredFilters, search: deferredSearch }}
          pageVariables={deferredPage}
          isPending={isPending}
          pager={pager}
          funnels={{ filters, statusOptions, customerOptions, onChange: next => setParams(next) }}
          sort={{ ascending, onToggle: () => setParams({ sortDir: ascending ? 'desc' : 'asc' }) }}
        />
      </StaleCursorBoundary>
      <FilterModal
        isOpen={mobileFilterOpen}
        onClose={() => setMobileFilterOpen(false)}
        filterGroups={groupFilterSheetGroups({ affected, statusOptions, customerOptions })}
        onFilterChange={next => setParams(fromFilterGroups(next))}
        currentFilters={filters}
      />
    </div>
  );
}

interface GroupsTableProps
  extends Omit<GroupsTableViewProps, 'page' | 'search'>, Pick<IncidentGroupsTableProps, 'unanswered'> {
  /** `search` is empty for none: only the `incident-affected` operation sends it. */
  query: { filter: InsightGroupFilter; sort: InsightGroupSortInput; search: string };
  pageVariables: CursorPagerVariables;
}

/** The rows' loading boundary, the whole output of its own component, under the stale-cursor boundary. */
function GroupsTableLoading(props: GroupsTableProps) {
  return (
    <LoadingSuspense bare label="Loading incidents">
      <GroupsTableReader {...props} />
    </LoadingSuspense>
  );
}

function GroupsTableReader(props: GroupsTableProps) {
  const tableGrid = useTableGrid(GROUPS_TABLE_KEY);
  const controls = useLoadingPagedTable();
  if (useLoadingScope()) {
    const { tab, unanswered, affected, funnels } = props;
    return (
      <LiveTable
        {...tableGrid}
        columns={loadingGroupColumns({ tab, unanswered, affected, statusLocked: funnels.statusOptions.length < 2 })}
        pageSize={GROUPS_PAGE_SIZE}
        {...controls}
      />
    );
  }
  return props.affected ? <AffectedGroupsPage {...props} /> : <GroupsPage {...props} />;
}

/** The page as before `incident-affected`: the rows count their devices. */
function GroupsPage({ query, pageVariables, ...props }: GroupsTableProps) {
  const variables: GroupsQueryType['variables'] = { filter: query.filter, sort: query.sort, ...pageVariables };
  const fetchKey = useInsightsFetchKey();
  const data = useLazyLoadQuery<GroupsQueryType>(incidentGroupsTableQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey,
  });
  const refetch = useRefetchPage<GroupsQueryType>(incidentGroupsTableQuery, variables);
  const { edges, pageInfo } = data.insightGroups;
  // TanStack keys its row model on `data`'s identity: the rows change only with the answer.
  const rows = useMemo(() => edges.map(edge => toIncidentGroupRow(edge.node)), [edges]);
  return <GroupsTableView {...props} search="" page={{ rows, pageInfo, refetch }} />;
}

/** The page with `incident-affected`: each row names what the incident affects, and the search narrows the rows. */
function AffectedGroupsPage({ query, pageVariables, ...props }: GroupsTableProps) {
  const variables: AffectedGroupsQueryType['variables'] = {
    filter: query.filter,
    sort: query.sort,
    search: query.search.trim() === '' ? null : query.search,
    ...pageVariables,
  };
  const fetchKey = useInsightsFetchKey();
  const data = useLazyLoadQuery<AffectedGroupsQueryType>(incidentGroupsTableAffectedQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey,
  });
  const refetch = useRefetchPage<AffectedGroupsQueryType>(incidentGroupsTableAffectedQuery, variables);
  const { edges, pageInfo } = data.insightGroups;
  const rows = useMemo(() => edges.map(edge => toIncidentGroupRow(edge.node, edge.node)), [edges]);
  return <GroupsTableView {...props} search={query.search} page={{ rows, pageInfo, refetch }} />;
}
