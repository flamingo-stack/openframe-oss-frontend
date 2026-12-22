'use client';

import type { CursorPagerVariables } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { incidentGroupsPagesAffectedQuery as AffectedGroupsQueryType } from '@/__generated__/incidentGroupsPagesAffectedQuery.graphql';
import type {
  incidentGroupsPagesQuery as GroupsQueryType,
  InsightGroupFilter,
  InsightGroupSortInput,
} from '@/__generated__/incidentGroupsPagesQuery.graphql';
import type { incidentGroupsPagesSourceQuery as SourceGroupsQueryType } from '@/__generated__/incidentGroupsPagesSourceQuery.graphql';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { useInsightsFetchKey } from '../hooks/use-insights-fetch-key';
import { GroupsTableView, type GroupsTableViewProps } from './incident-groups-table-view';
import { toIncidentGroupRow, toIncidentSource } from './insight-group-row-fields';

/**
 * One page of incidents, its cursor in the URL. The API has no facets and no count for groups: the funnels offer every
 * value the enum has, and the range shows no total.
 */
const incidentGroupsPagesQuery = graphql`
  query incidentGroupsPagesQuery(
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

/**
 * {@link incidentGroupsPagesQuery} with what each incident affects and the search: only while `incident-affected` is
 * on. A backend before them refuses the whole document, so they are never in the one above.
 */
const incidentGroupsPagesAffectedQuery = graphql`
  query incidentGroupsPagesAffectedQuery(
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
 * {@link incidentGroupsPagesAffectedQuery} with what opened each incident: only while `incident-source` is on, for the
 * same reason.
 */
const incidentGroupsPagesSourceQuery = graphql`
  query incidentGroupsPagesSourceQuery(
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
          ...insightGroupRowFields_source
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

export interface GroupsTableProps extends Omit<GroupsTableViewProps, 'page' | 'search'> {
  /** `search` is empty for none: only the operations of `incident-affected` on send it. */
  query: { filter: InsightGroupFilter; sort: InsightGroupSortInput; search: string };
  pageVariables: CursorPagerVariables;
}

/** One page of the grouped list, read by the operation the flags allow. */
export function IncidentGroupsPage(props: GroupsTableProps) {
  if (props.withSource) return <SourceGroupsPage {...props} />;
  return props.affected ? <AffectedGroupsPage {...props} /> : <GroupsPage {...props} />;
}

/** The variables of the operations that search: the affected one and the source one take the same. */
function searchVariables({ filter, sort, search }: GroupsTableProps['query'], pageVariables: CursorPagerVariables) {
  return { filter, sort, search: search.trim() === '' ? null : search, ...pageVariables };
}

/** The page as before `incident-affected`: the rows count their devices. */
function GroupsPage({ query, pageVariables, ...props }: GroupsTableProps) {
  const variables: GroupsQueryType['variables'] = { filter: query.filter, sort: query.sort, ...pageVariables };
  const fetchKey = useInsightsFetchKey();
  const data = useLazyLoadQuery<GroupsQueryType>(incidentGroupsPagesQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey,
  });
  const refetch = useRefetchPage<GroupsQueryType>(incidentGroupsPagesQuery, variables);
  const { edges, pageInfo } = data.insightGroups;
  // TanStack keys its row model on `data`'s identity: the rows change only with the answer.
  const rows = useMemo(() => edges.map(edge => toIncidentGroupRow(edge.node)), [edges]);
  return <GroupsTableView {...props} search="" page={{ rows, pageInfo, refetch }} />;
}

/** The page with `incident-affected`: each row names what the incident affects, and the search narrows the rows. */
function AffectedGroupsPage({ query, pageVariables, ...props }: GroupsTableProps) {
  const variables: AffectedGroupsQueryType['variables'] = searchVariables(query, pageVariables);
  const fetchKey = useInsightsFetchKey();
  const data = useLazyLoadQuery<AffectedGroupsQueryType>(incidentGroupsPagesAffectedQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey,
  });
  const refetch = useRefetchPage<AffectedGroupsQueryType>(incidentGroupsPagesAffectedQuery, variables);
  const { edges, pageInfo } = data.insightGroups;
  const rows = useMemo(() => edges.map(edge => toIncidentGroupRow(edge.node, edge.node)), [edges]);
  return <GroupsTableView {...props} search={query.search} page={{ rows, pageInfo, refetch }} />;
}

/** The page with `incident-source`: the page above, each row also saying what opened the incident. */
function SourceGroupsPage({ query, pageVariables, ...props }: GroupsTableProps) {
  const variables: SourceGroupsQueryType['variables'] = searchVariables(query, pageVariables);
  const fetchKey = useInsightsFetchKey();
  const data = useLazyLoadQuery<SourceGroupsQueryType>(incidentGroupsPagesSourceQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey,
  });
  const refetch = useRefetchPage<SourceGroupsQueryType>(incidentGroupsPagesSourceQuery, variables);
  const { edges, pageInfo } = data.insightGroups;
  const rows = useMemo(
    () => edges.map(({ node }) => ({ ...toIncidentGroupRow(node, node), source: toIncidentSource(node) })),
    [edges],
  );
  return <GroupsTableView {...props} search={query.search} page={{ rows, pageInfo, refetch }} />;
}
