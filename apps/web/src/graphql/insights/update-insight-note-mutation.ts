/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

/** Rewrites a note's text (author only). The payload updates the note record in place. */
export const updateInsightNoteMutation = graphql`
  mutation updateInsightNoteMutation($input: UpdateInsightNoteInput!) {
    updateInsightNote(input: $input) {
      id
      content
      updatedAt
    }
  }
`;
