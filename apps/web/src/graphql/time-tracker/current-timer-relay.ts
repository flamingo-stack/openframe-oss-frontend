/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

export const currentTimerRelayQuery = graphql`
  query currentTimerRelayQuery {
    currentTimer {
      ...timeEntryFields_timeEntry @relay(mask: false)
    }
  }
`;
