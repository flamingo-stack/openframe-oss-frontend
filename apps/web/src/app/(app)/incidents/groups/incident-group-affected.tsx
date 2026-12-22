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
import { useMemo } from 'react';
import { graphql, readInlineData, useLazyLoadQuery } from 'react-relay';
import type { incidentGroupAffected_attackTechnique$key } from '@/__generated__/incidentGroupAffected_attackTechnique.graphql';
import type { incidentGroupAffectedEntitiesQuery as EntitiesQueryType } from '@/__generated__/incidentGroupAffectedEntitiesQuery.graphql';
import type {
  incidentGroupAffectedQuery as AffectedQueryType,
  InsightFilter,
} from '@/__generated__/incidentGroupAffectedQuery.graphql';
import type { insightGroupMemberFields_affected$key } from '@/__generated__/insightGroupMemberFields_affected.graphql';
import type { insightGroupMemberFields_insight$key } from '@/__generated__/insightGroupMemberFields_insight.graphql';
import { LiveTable } from '@/app/components/shared/live-table';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { TableLayoutScope, useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useLoadingPagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { useIncidentAffected } from '../hooks/use-incidents-gate';
import { useInsightsFetchKey } from '../hooks/use-insights-fetch-key';
import { affectedColumns, type AffectedIncidentMember } from './incident-group-affected-columns';
import {
  AFFECTED_PAGE_SIZE,
  AFFECTED_PREFIX,
  AFFECTED_TABLE_KEY,
  AffectedTableView,
  type AffectedTableViewProps,
} from './incident-group-affected-table-view';
import { isMemberStatusFilter, MEMBER_STATUS_FILTERS, type MemberStatusFilter } from './incident-member-labels';
import { type IncidentGroupMember, toIncidentGroupMember } from './insight-group-member-fields';

const attackTechniqueFragment = graphql`
  fragment incidentGroupAffected_attackTechnique on Insight @inline {
    attackTechnique {
      id
      name
      url
    }
  }
`;

function toAffectedMember(
  node: insightGroupMemberFields_insight$key & incidentGroupAffected_attackTechnique$key,
  affectedRef?: insightGroupMemberFields_affected$key,
): AffectedIncidentMember {
  const { attackTechnique } = readInlineData(attackTechniqueFragment, node);
  return { ...toIncidentGroupMember(node, affectedRef), attackTechnique };
}

/**
 * One page of an incident's devices, the device that opened it first. The facets ride the same operation: the Status
 * funnel's counts and the range's total.
 */
const incidentGroupAffectedQuery = graphql`
  query incidentGroupAffectedQuery($filter: InsightFilter!, $first: Int, $after: String, $last: Int, $before: String) {
    insights(
      filter: $filter
      sort: { field: DETECTED_AT, direction: ASC }
      first: $first
      after: $after
      last: $last
      before: $before
    ) {
      edges {
        node {
          ...insightGroupMemberFields_insight
          ...incidentGroupAffected_attackTechnique
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
    insightFilters(filter: $filter) {
      statuses {
        ...incidentMemberLabels_statusFacet
      }
      filteredCount
    }
  }
`;

/**
 * {@link incidentGroupAffectedQuery} with what each finding is about: only while `incident-affected` is on. A backend
 * before the field refuses the whole document, so it is never in the one above.
 */
const incidentGroupAffectedEntitiesQuery = graphql`
  query incidentGroupAffectedEntitiesQuery(
    $filter: InsightFilter!
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    insights(
      filter: $filter
      sort: { field: DETECTED_AT, direction: ASC }
      first: $first
      after: $after
      last: $last
      before: $before
    ) {
      edges {
        node {
          ...insightGroupMemberFields_insight
          ...insightGroupMemberFields_affected
          ...incidentGroupAffected_attackTechnique
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
    insightFilters(filter: $filter) {
      statuses {
        ...incidentMemberLabels_statusFacet
      }
      filteredCount
    }
  }
`;

const AFFECTED_PARAMS = defineParamSchema({ status: { type: 'array', default: [] } });

interface IncidentGroupAffectedProps {
  /** The raw group id: the insight filter takes it. */
  insightGroupId: string;
  /** The incident is still open: an open device's row offers Resolve. */
  open: boolean;
  /** Resolve one device: the caller's dialog, with that device chosen. */
  onResolveDevice: (member: IncidentGroupMember) => void;
}

/**
 * The Affected tab: the incident's devices, one page at a time, each with its own state (Open, Cleared, Resolved,
 * Archived), the threshold it was measured against, the ATT&CK technique saved on its finding and when it joined.
 * Status narrows to Open or Resolved. With `incident-affected` each row is named by what its finding is about, and only
 * a device opens the device page.
 */
export function IncidentGroupAffected(props: IncidentGroupAffectedProps) {
  return (
    <TableLayoutScope>
      <AffectedList {...props} />
    </TableLayoutScope>
  );
}

function AffectedList(props: IncidentGroupAffectedProps) {
  const affected = useIncidentAffected();
  const { params, setParams } = useApiParams(AFFECTED_PARAMS, {
    prefix: AFFECTED_PREFIX,
    resetKeys: CURSOR_PAGER_KEYS,
    resetHistory: 'push',
  });
  const chosen = params.status.filter(isMemberStatusFilter);
  const pager = useCursorPager({
    prefix: AFFECTED_PREFIX,
    pageSize: AFFECTED_PAGE_SIZE,
    ...PAGED_LISTS.insights,
    resetOn: JSON.stringify(chosen),
  });
  const chosenKey = chosen.join(',');
  const filter = useMemo<InsightFilter>(() => {
    const picked = chosenKey ? (chosenKey.split(',') as MemberStatusFilter[]) : [];
    const statuses = picked.flatMap(key => MEMBER_STATUS_FILTERS[key].statuses);
    return { insightGroupIds: [props.insightGroupId], ...(statuses.length > 0 && { statuses }) };
  }, [chosenKey, props.insightGroupId]);
  const { deferredFilters, deferredPage, isPending } = useDeferredQuery(filter, '', pager.variables);

  return (
    <StaleCursorBoundary cursor={readCursor(deferredPage)} onStaleCursor={pager.dropCursor}>
      <AffectedTableLoading
        affected={affected}
        filter={deferredFilters}
        pageVariables={deferredPage}
        isPending={isPending}
        pager={pager}
        chosen={chosen}
        onChosenChange={status => setParams({ status })}
        open={props.open}
        onResolveDevice={props.onResolveDevice}
      />
    </StaleCursorBoundary>
  );
}

interface AffectedTableProps extends Omit<AffectedTableViewProps, 'page'> {
  filter: InsightFilter;
  pageVariables: CursorPagerVariables;
}

/** The rows' loading boundary, the whole output of its own component, under the stale-cursor boundary. */
function AffectedTableLoading(props: AffectedTableProps) {
  return (
    <LoadingSuspense bare label="Loading the incident's devices">
      <AffectedTableReader {...props} />
    </LoadingSuspense>
  );
}

function AffectedTableReader(props: AffectedTableProps) {
  const tableGrid = useTableGrid(AFFECTED_TABLE_KEY);
  const controls = useLoadingPagedTable(AFFECTED_PREFIX);
  if (useLoadingScope()) {
    return (
      <LiveTable
        {...tableGrid}
        columns={affectedColumns({ statusOptions: null, affected: props.affected, renderActions: () => null })}
        pageSize={AFFECTED_PAGE_SIZE}
        stickyHeader={false}
        itemName="device"
        {...controls}
      />
    );
  }
  return props.affected ? <EntitiesPage {...props} /> : <MembersPage {...props} />;
}

/** The page as before `incident-affected`: every row a device. */
function MembersPage({ filter, pageVariables, ...props }: AffectedTableProps) {
  const variables: AffectedQueryType['variables'] = { filter, ...pageVariables };
  const fetchKey = useInsightsFetchKey();
  const data = useLazyLoadQuery<AffectedQueryType>(incidentGroupAffectedQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey,
  });
  const refetch = useRefetchPage<AffectedQueryType>(incidentGroupAffectedQuery, variables);
  const { edges, pageInfo } = data.insights;
  const rows = useMemo(() => edges.map(({ node }) => toAffectedMember(node)), [edges]);
  const { statuses, filteredCount } = data.insightFilters;
  return <AffectedTableView {...props} page={{ rows, pageInfo, facets: { statuses, filteredCount }, refetch }} />;
}

/** The page with `incident-affected`: each row named by what its finding is about. */
function EntitiesPage({ filter, pageVariables, ...props }: AffectedTableProps) {
  const variables: EntitiesQueryType['variables'] = { filter, ...pageVariables };
  const fetchKey = useInsightsFetchKey();
  const data = useLazyLoadQuery<EntitiesQueryType>(incidentGroupAffectedEntitiesQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey,
  });
  const refetch = useRefetchPage<EntitiesQueryType>(incidentGroupAffectedEntitiesQuery, variables);
  const { edges, pageInfo } = data.insights;
  const rows = useMemo(() => edges.map(({ node }) => toAffectedMember(node, node)), [edges]);
  const { statuses, filteredCount } = data.insightFilters;
  return <AffectedTableView {...props} page={{ rows, pageInfo, facets: { statuses, filteredCount }, refetch }} />;
}
