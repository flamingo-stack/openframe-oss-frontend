/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

/** resolved | archived → new. See `acknowledgeInsightMutation` for the payload shape. */
export const reopenInsightMutation = graphql`
  mutation reopenInsightMutation($input: InsightIdInput!) {
    reopenInsight(input: $input) {
      id
      status
      snoozedUntil
    }
  }
`;
