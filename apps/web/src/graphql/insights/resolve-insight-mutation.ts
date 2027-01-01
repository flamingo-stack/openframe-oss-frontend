/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

/** Any open status → resolved. See `acknowledgeInsightMutation` for the payload shape. */
export const resolveInsightMutation = graphql`
  mutation resolveInsightMutation($input: InsightIdInput!) {
    resolveInsight(input: $input) {
      id
      status
      snoozedUntil
    }
  }
`;
