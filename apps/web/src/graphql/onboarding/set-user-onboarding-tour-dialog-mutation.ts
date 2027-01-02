/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

export const setUserOnboardingTourDialogMutation = graphql`
  mutation setUserOnboardingTourDialogMutation($dialogId: String!) {
    setUserOnboardingTourDialog(dialogId: $dialogId) {
      completedSteps
      completed
      completedAt
      skipped
      skippedAt
      tourDialogId
      setupSeen
    }
  }
`;
