/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

/** new | acknowledged → snoozed until `until`. See `acknowledgeInsightMutation` for the payload shape. */
export const snoozeInsightMutation = graphql`
  mutation snoozeInsightMutation($input: SnoozeInsightInput!) {
    snoozeInsight(input: $input) {
      id
      status
      snoozedUntil
    }
  }
`;
