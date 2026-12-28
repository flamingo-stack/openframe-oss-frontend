'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  CURSOR_PAGER_KEYS,
  type CursorPagerVariables,
  useApiParams,
  useCursorPager,
} from '@flamingo-stack/openframe-frontend-core/hooks';
import { defineParamSchema } from '@flamingo-stack/openframe-frontend-core/utils';
import { type ReactNode, useMemo } from 'react';
import { graphql, readInlineData, useLazyLoadQuery } from 'react-relay';
import type { deviceIncidentGroupsTable_incident$key } from '@/__generated__/deviceIncidentGroupsTable_incident.graphql';
import type { deviceIncidentGroupsTable_source$key } from '@/__generated__/deviceIncidentGroupsTable_source.graphql';
import type {
  deviceIncidentGroupsTableSourceQuery as SourceQueryType,
  InsightFilter,
} from '@/__generated__/deviceIncidentGroupsTableSourceQuery.graphql';
import { LiveTable } from '@/app/components/shared/live-table';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { TableLayoutScope, useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useMingoHidden } from '@/app/hooks/use-mingo-access';
import { useLoadingPagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { InsightSource } from '@/generated/schema-enums';
import { knownValues } from '@/lib/exhaustive-map';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { pendingRowActions } from '../components/pending-row-actions';
import { useIncidentSource } from '../hooks/use-incidents-gate';
import { useInsightsFetchKey } from '../hooks/use-insights-fetch-key';
import { type DeviceIncident, DEVICE_COLUMNS, deviceIncidentColumns } from './device-incident-groups-columns';
import {
  DEVICE_PAGE_SIZE,
  DEVICE_PREFIX,
  DEVICE_TABLE_KEY,
  DeviceTableView,
  type DeviceTableViewProps,
  ROW_ACTIONS_LABEL,
} from './device-incident-groups-table-view';
import { SOURCE_OPTIONS } from './incident-groups-filters';
import {
  type CountedOption,
  isMemberStatusFilter,
  MEMBER_STATUS_FILTERS,
  type MemberStatusFilter,
  memberStatusOptions,
} from './incident-member-labels';
import { toIncidentGroupMember } from './insight-group-member-fields';

const DEVICE_PARAMS = defineParamSchema({
  status: { type: 'array', default: [] },
  source: { type: 'array', default: [] },
});
/** With nothing chosen the tab lists the incidents still open on the device. */
const ACTIVE: readonly MemberStatusFilter[] = ['OPEN'];

/** A row of the tab: the device's own finding and what the incident is. */
const deviceIncidentGroupsTableIncidentFragment = graphql`
  fragment deviceIncidentGroupsTable_incident on Insight @inline {
    ...insightGroupMemberFields_insight
    title
    type
    severity
    insightGroupId
  }
`;

/**
 * What opened the incident, beside the row step: only the operation for `incident-source` spreads it. A backend before
 * the field refuses the whole document.
 */
const deviceIncidentGroupsTableSourceFragment = graphql`
  fragment deviceIncidentGroupsTable_source on Insight @inline {
    source
  }
`;

/** The row; `sourceRef` from the operation that asks what opened each incident. */
function toDeviceIncident(
  ref: deviceIncidentGroupsTable_incident$key,
  sourceRef?: deviceIncidentGroupsTable_source$key,
): DeviceIncident {
  const node = readInlineData(deviceIncidentGroupsTableIncidentFragment, ref);
  return {
    member: toIncidentGroupMember(node),
    title: node.title,
    type: node.type,
    severity: node.severity,
    insightGroupId: node.insightGroupId ?? null,
    ...(sourceRef && { source: readInlineData(deviceIncidentGroupsTableSourceFragment, sourceRef).source }),
  };
}

/**
 * One page of the device's findings, newest first, each the device's own part in an incident. The facets ride the
 * same operation: the Status funnel's counts, and whether the device has any incident at all.
 */
const deviceIncidentGroupsTableQuery = graphql`
  query deviceIncidentGroupsTableQuery(
    $filter: InsightFilter!
    $facetFilter: InsightFilter!
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    insights(
      filter: $filter
      sort: { field: DETECTED_AT, direction: DESC }
      first: $first
      after: $after
      last: $last
      before: $before
    ) {
      edges {
        node {
          ...deviceIncidentGroupsTable_incident
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
    insightFilters(filter: $facetFilter) {
      statuses {
        ...incidentMemberLabels_statusFacet
      }
    }
  }
`;

/**
 * {@link deviceIncidentGroupsTableQuery} with what opened each incident and the Source funnel's counts: only while
 * `incident-source` is on. A backend before them refuses the whole document, so they are never in the one above.
 */
const deviceIncidentGroupsTableSourceQuery = graphql`
  query deviceIncidentGroupsTableSourceQuery(
    $filter: InsightFilter!
    $facetFilter: InsightFilter!
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    insights(
      filter: $filter
      sort: { field: DETECTED_AT, direction: DESC }
      first: $first
      after: $after
      last: $last
      before: $before
    ) {
      edges {
        node {
          ...deviceIncidentGroupsTable_incident
          ...deviceIncidentGroupsTable_source
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
    insightFilters(filter: $facetFilter) {
      statuses {
        ...incidentMemberLabels_statusFacet
      }
      sources {
        value
        count
      }
    }
  }
`;

/** The Source funnel: every source, as the Incidents page offers them, each counted from the findings' facet. */
function sourceOptions(facet: ReadonlyArray<{ value: string; count: number }>): CountedOption[] {
  return SOURCE_OPTIONS.map(option => ({
    ...option,
    count: facet.find(entry => entry.value === option.value)?.count ?? 0,
  }));
}

interface DeviceIncidentGroupsTableProps {
  /** Raw `Machine.machineId`. */
  machineId: string;
  /** What a device that has never had an incident shows in place of the table. */
  emptyState: ReactNode;
  /**
   * `incident-groups` has not answered, so the tab may still be the per-finding list: the loading form leaves out the
   * Joined column, which only this one has.
   */
  unanswered: boolean;
}

/**
 * Device → Incidents with grouped incidents: each incident the device is part of, with the device's own state in it
 * (Open, Cleared, Resolved). The incidents still open on the device by default; Resolved lists the past ones. With
 * `incident-source` each row also says what opened the incident, and Source narrows the list by it.
 */
export function DeviceIncidentGroupsTable(props: DeviceIncidentGroupsTableProps) {
  const withSource = useIncidentSource();
  return (
    <TableLayoutScope>
      {/* Keyed by the flag: the list mounts afresh once it answers, so its deferred filters start from the URL's sources
          instead of asking once more without them. */}
      <DeviceIncidentsList key={String(withSource)} {...props} withSource={withSource} />
    </TableLayoutScope>
  );
}

interface DeviceIncidentsListProps extends DeviceIncidentGroupsTableProps {
  withSource: boolean;
}

function DeviceIncidentsList({ machineId, emptyState, unanswered, withSource }: DeviceIncidentsListProps) {
  const { params, setParams } = useApiParams(DEVICE_PARAMS, {
    prefix: DEVICE_PREFIX,
    resetKeys: CURSOR_PAGER_KEYS,
    resetHistory: 'push',
  });
  const { status, source } = params;
  const pager = useCursorPager({
    prefix: DEVICE_PREFIX,
    pageSize: DEVICE_PAGE_SIZE,
    ...PAGED_LISTS.insights,
    resetOn: JSON.stringify({ status, source }),
  });
  const { chosen, filters } = useMemo(() => {
    const statuses = status.filter(isMemberStatusFilter);
    // The flag off, the list reads no source, whatever the URL says: a backend without it refuses the request.
    const sources = withSource ? knownValues(InsightSource, source) : [];
    const device: InsightFilter = { machineIds: [machineId] };
    const filter: InsightFilter = {
      ...device,
      statuses: (statuses.length > 0 ? statuses : ACTIVE).flatMap(key => MEMBER_STATUS_FILTERS[key].statuses),
      ...(sources.length > 0 && { sources }),
    };
    return {
      chosen: { status: statuses, source: sources },
      // Two funnels, each counted under the other's choice: the server leaves a facet's own filter out of its counts.
      filters: { filter, facetFilter: withSource ? filter : device },
    };
  }, [status, source, withSource, machineId]);
  const { deferredFilters, deferredPage, isPending } = useDeferredQuery(filters, '', pager.variables);

  return (
    <StaleCursorBoundary cursor={readCursor(deferredPage)} onStaleCursor={pager.dropCursor}>
      <DeviceTableLoading
        emptyState={emptyState}
        unanswered={unanswered}
        withSource={withSource}
        filters={deferredFilters}
        pageVariables={deferredPage}
        isPending={isPending}
        pager={pager}
        chosen={chosen}
        onChosenChange={next => setParams(next)}
      />
    </StaleCursorBoundary>
  );
}

interface DeviceTableProps
  extends Omit<DeviceTableViewProps, 'page'>, Pick<DeviceIncidentGroupsTableProps, 'unanswered'> {
  filters: { filter: InsightFilter; facetFilter: InsightFilter };
  pageVariables: CursorPagerVariables;
}

/** The rows' loading boundary, the whole output of its own component, under the stale-cursor boundary. */
function DeviceTableLoading(props: DeviceTableProps) {
  return (
    <LoadingSuspense bare label="Loading this device's incidents">
      <DeviceTableReader {...props} />
    </LoadingSuspense>
  );
}

function DeviceTableReader(props: DeviceTableProps) {
  const tableGrid = useTableGrid(DEVICE_TABLE_KEY);
  const controls = useLoadingPagedTable(DEVICE_PREFIX);
  const withMingo = !useMingoHidden();
  if (useLoadingScope()) {
    const columns = deviceIncidentColumns({
      options: null,
      withSource: props.withSource,
      withMingo,
      renderActions: pendingRowActions(ROW_ACTIONS_LABEL),
    });
    return (
      <LiveTable
        {...tableGrid}
        columns={props.unanswered ? columns.filter(column => column.id !== DEVICE_COLUMNS.joined.id) : columns}
        pageSize={DEVICE_PAGE_SIZE}
        itemName="incident"
        {...controls}
      />
    );
  }
  return <DeviceTablePage {...props} />;
}

/** One page of the device's findings, read by the operation the flag allows. */
function DeviceTablePage({ withSource, filters, pageVariables, ...props }: DeviceTableProps) {
  const operation = withSource ? deviceIncidentGroupsTableSourceQuery : deviceIncidentGroupsTableQuery;
  const variables: SourceQueryType['variables'] = { ...filters, ...pageVariables };
  const fetchKey = useInsightsFetchKey();
  // Typed as the larger operation: the smaller one has no source, so it is read only under `withSource`.
  const data = useLazyLoadQuery<SourceQueryType>(operation, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey,
  });
  const refetch = useRefetchPage<SourceQueryType>(operation, variables);
  const { edges, pageInfo } = data.insights;
  const incidents = useMemo<DeviceIncident[]>(
    () => edges.map(({ node }) => toDeviceIncident(node, withSource ? node : undefined)),
    [edges, withSource],
  );
  const options = {
    status: memberStatusOptions(data.insightFilters.statuses),
    source: withSource ? sourceOptions(data.insightFilters.sources) : [],
  };
  return <DeviceTableView {...props} withSource={withSource} page={{ incidents, pageInfo, options, refetch }} />;
}
