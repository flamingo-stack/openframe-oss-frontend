/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

/**
 * Execution history for a single SCHEDULE — the per-script
 * `scriptExecutions(scriptId:)` query (`script-executions-relay.ts`) keyed by
 * `scheduleId` instead. Rows are the same `ScriptExecution` records the
 * schedule produced (stamped with `scheduleId` at dispatch), so the table, the
 * filters and the row → execution-details link are shared with the script tab.
 *
 * {@link scheduleExecutionsRelayPagedQuery} reads one page per request, its
 * cursor in the URL, no `@connection`, so a cursor from a link reads exactly its
 * page. The list pages back on the server, so it takes all four page arguments.
 * Two pages read it: the schedule's Execution History tab (`execCursor`) and
 * Schedule Run Details (`cursor`), which scopes the rows and the facets to one
 * run with `filter.executionIds` and sends the user's term as `search`.
 *
 * `scheduleExecutionFilters` (the facets) rides the same operation. Facet semantics
 * match `scriptExecutionFilters`: the backend excludes each facet's OWN group
 * when narrowing, so a group's options don't vanish while the user
 * multi-selects within it.
 *
 * `sort` (`{ field: "dispatchedAt", direction }`) and the date range in `filter`
 * come from the Execution column's calendar, exactly as on the per-script query.
 */
export const scheduleExecutionsRelayPagedQuery = graphql`
  query scheduleExecutionsRelayPagedQuery(
    $scheduleId: ID!
    $filter: ScriptExecutionFilterInput
    $search: String
    $sort: SortInput
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    scheduleExecutions(
      scheduleId: $scheduleId
      filter: $filter
      search: $search
      sort: $sort
      first: $first
      after: $after
      last: $last
      before: $before
    ) {
      filteredCount
      edges {
        node {
          # The shared row selection (execution-fields.ts).
          ...executionFields_execution
          # The second line of the "Executed by" cell, and the one field this
          # list adds to that fragment. A schedule runs SEVERAL scripts, so
          # which one this row is stays the open question here — the schedule
          # itself is already the page title. The per-script tab does not select
          # it (there it would repeat its own page title), which is what keeps
          # that line off those rows.
          scriptName
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
    # A page move asks for the facets again with the same filter and search
    # (the same answer); a facets query of its own would save that if it ever
    # shows up as slow.
    scheduleExecutionFilters(scheduleId: $scheduleId, filter: $filter, search: $search) {
      ...executionFacets_filters
    }
  }
`;
