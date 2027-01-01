/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

// Dev/QA only: the field exists in the schema only where flag onboarding-skip is on.
export const resetTenantOnboardingMutation = graphql`
  mutation resetTenantOnboardingMutation {
    resetTenantOnboarding {
      completedSteps
      completed
      completedAt
    }
  }
`;
