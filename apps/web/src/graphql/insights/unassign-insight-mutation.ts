/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

/** Drops the current assignee. See `assignInsightMutation` for the payload shape. */
export const unassignInsightMutation = graphql`
  mutation unassignInsightMutation($input: InsightIdInput!) {
    unassignInsight(input: $input) {
      id
      assigneeId
      assignee {
        id
      }
    }
  }
`;
