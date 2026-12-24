'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { Filter02Icon, SearchIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Button,
  DataTable,
  FilterModal,
  Input,
  PageLayout,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { CURSOR_PAGER_KEYS, useApiParams, useCursorPager } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { InsightGroupFilter, InsightGroupSortInput } from '@/__generated__/incidentGroupsPagesQuery.graphql';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useSearchParam } from '@/app/hooks/use-search-param';
import {
  InsightAffectedType,
  InsightSeverity,
  InsightSource,
  InsightStatus,
  InsightType,
} from '@/generated/schema-enums';
import { knownValues } from '@/lib/exhaustive-map';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { type IncidentsTab, routes } from '@/lib/routes';
import { INCIDENT_TAB_VIEWS } from '../components/incidents-tabs';
import { useIncidentAffected, useIncidentSource } from '../hooks/use-incidents-gate';
import { INCIDENT_STATUS_LABELS } from '../utils/incident-labels';
import { incidentSettingsAction } from './incident-group-menu-items';
import {
  enumOptions,
  fromFilterGroups,
  GROUP_LIST_PARAMS,
  groupFilterSheetGroups,
  groupSortField,
  MAX_GROUP_SEARCH_LENGTH,
} from './incident-groups-filters';
import { GroupsLoadingTable } from './incident-groups-loading-table';
import { type GroupsTableProps, IncidentGroupsPage } from './incident-groups-pages';
import { INCIDENT_GROUP_TAB_VIEWS } from './incident-groups-tab-views';
import { GROUPS_PAGE_SIZE } from './incident-groups-table-view';
import { useIncidentGroupCustomers } from './use-incident-group-customers';

interface IncidentGroupsTableProps {
  tab: IncidentsTab;
  /**
   * `incident-groups` has not answered, so the page may still be the per-finding list. The loading form then draws only
   * what both lists have: no Settings button, no Detected column, and a bar where their titles differ.
   */
  unanswered: boolean;
}

/**
 * One tab of the grouped Incidents page: one row per incident (a problem at a customer, however many devices have it),
 * narrowed by category, severity and status, ordered by when it was detected. With `incident-affected` it also names
 * what each incident affects, filters by its type and customer, and searches; with `incident-source` it also says what
 * opened each incident and filters by it.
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
      <TableLayoutScope>
        <IncidentGroupsList tab={tab} unanswered={unanswered} />
      </TableLayoutScope>
    </PageLayout>
  );
}

function IncidentGroupsList({ tab, unanswered }: IncidentGroupsTableProps) {
  const view = INCIDENT_GROUP_TAB_VIEWS[tab];
  const affected = useIncidentAffected();
  const withSource = useIncidentSource();
  const { params, setParams } = useApiParams(GROUP_LIST_PARAMS, {
    resetKeys: CURSOR_PAGER_KEYS,
    resetHistory: 'push',
  });
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  // A flag off, the list reads none of what it adds, whatever the URL says: it looks and asks as before.
  const search = affected ? params.search.slice(0, MAX_GROUP_SEARCH_LENGTH) : '';
  const { search: searchInput, setSearch: setSearchInput } = useSearchParam(search, value =>
    setParams({ search: value }),
  );
  const ascending = params.sortDir === 'asc';
  const sortField = groupSortField(params.sortBy, affected);
  const { type, source, severity, status, affectedType, organizationId } = params;
  const pager = useCursorPager({
    pageSize: GROUPS_PAGE_SIZE,
    ...PAGED_LISTS.insightGroups,
    resetOn: JSON.stringify({
      type,
      source,
      severity,
      status,
      affectedType,
      organizationId,
      search,
      sortField,
      ascending,
      affected,
      withSource,
    }),
  });
  // URL params are untyped strings: only real enum members reach the query and the funnels, and a status only when
  // the tab lists it.
  const { query, filters } = useMemo(() => {
    const types = knownValues(InsightType, type);
    const sources = withSource ? knownValues(InsightSource, source) : [];
    const severities = knownValues(InsightSeverity, severity);
    const statuses =
      view.statuses.length > 1 ? knownValues(InsightStatus, status).filter(value => view.statuses.includes(value)) : [];
    const affectedTypes = affected ? knownValues(InsightAffectedType, affectedType) : [];
    const organizationIds = affected ? organizationId : [];
    const filter: InsightGroupFilter = {
      statuses: statuses.length > 0 ? statuses : [...view.statuses],
      ...(types.length > 0 && { types }),
      ...(sources.length > 0 && { sources }),
      ...(severities.length > 0 && { severities }),
      ...(affectedTypes.length > 0 && { affectedTypes }),
      ...(organizationIds.length > 0 && { organizationIds }),
    };
    const sort: InsightGroupSortInput = { field: sortField, direction: ascending ? 'ASC' : 'DESC' };
    return {
      query: { filter, sort },
      filters: {
        type: types,
        source: sources,
        severity: severities,
        status: statuses,
        affectedType: affectedTypes,
        organizationId: organizationIds,
      },
    };
  }, [
    type,
    source,
    severity,
    status,
    affectedType,
    organizationId,
    affected,
    withSource,
    sortField,
    ascending,
    view.statuses,
  ]);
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
    <DataTable.Frame className="flex flex-col">
      <DataTable.Frame.Toolbar
        className={cn(
          '-mt-[var(--spacing-system-s)] flex justify-end gap-[var(--spacing-system-xs)] py-[var(--spacing-system-s)]',
          !affected && 'content-md:hidden',
        )}
      >
        {affected && (
          <Input
            userValue
            placeholder="Search for Incidents"
            value={searchInput}
            maxLength={MAX_GROUP_SEARCH_LENGTH}
            onChange={e => setSearchInput(e.target.value)}
            startAdornment={<SearchIcon className="size-4 content-md:size-6" />}
          />
        )}
        {mobileFilterButton}
      </DataTable.Frame.Toolbar>
      <StaleCursorBoundary cursor={readCursor(deferredPage)} onStaleCursor={pager.dropCursor}>
        <GroupsTableLoading
          tab={tab}
          unanswered={unanswered}
          affected={affected}
          withSource={withSource}
          query={{ ...deferredFilters, search: deferredSearch }}
          pageVariables={deferredPage}
          isPending={isPending}
          pager={pager}
          funnels={{ filters, statusOptions, customerOptions, onChange: next => setParams(next) }}
          sort={{ field: sortField, ascending, onChange: next => setParams(next) }}
        />
      </StaleCursorBoundary>
      <FilterModal
        isOpen={mobileFilterOpen}
        onClose={() => setMobileFilterOpen(false)}
        filterGroups={groupFilterSheetGroups({ affected, withSource, statusOptions, customerOptions })}
        onFilterChange={next => setParams(fromFilterGroups(next))}
        currentFilters={filters}
      />
    </DataTable.Frame>
  );
}

type GroupsListTableProps = GroupsTableProps & Pick<IncidentGroupsTableProps, 'unanswered'>;

/** The rows' loading boundary, the whole output of its own component, under the stale-cursor boundary. */
function GroupsTableLoading(props: GroupsListTableProps) {
  return (
    <LoadingSuspense bare label="Loading incidents">
      <GroupsTableReader {...props} />
    </LoadingSuspense>
  );
}

function GroupsTableReader({ unanswered, ...props }: GroupsListTableProps) {
  if (useLoadingScope()) {
    const { tab, affected, withSource, funnels } = props;
    const statusLocked = funnels.statusOptions.length < 2;
    return (
      <GroupsLoadingTable
        tab={tab}
        unanswered={unanswered}
        affected={affected}
        withSource={withSource}
        statusLocked={statusLocked}
      />
    );
  }
  return <IncidentGroupsPage {...props} />;
}
