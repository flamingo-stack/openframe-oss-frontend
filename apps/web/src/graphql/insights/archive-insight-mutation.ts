/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

/** resolved → archived. See `acknowledgeInsightMutation` for the payload shape. */
export const archiveInsightMutation = graphql`
  mutation archiveInsightMutation($input: InsightIdInput!) {
    archiveInsight(input: $input) {
      id
      status
      snoozedUntil
    }
  }
`;
