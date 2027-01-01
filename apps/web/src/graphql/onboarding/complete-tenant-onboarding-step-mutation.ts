/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

export const completeTenantOnboardingStepMutation = graphql`
  mutation completeTenantOnboardingStepMutation($step: TenantOnboardingStep!) {
    completeTenantOnboardingStep(step: $step) {
      completedSteps
      completed
      completedAt
    }
  }
`;
