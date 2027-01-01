/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

export const createScriptMutation = graphql`
  mutation createScriptMutation($input: CreateScriptInput!) {
    createScript(input: $input) {
      id
      name
    }
  }
`;
