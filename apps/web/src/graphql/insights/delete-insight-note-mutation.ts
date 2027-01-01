/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

/**
 * Removes a note (author only). The mutation returns the removed note's id, so
 * `@deleteEdge` on the field itself drops its edge from the notes connection.
 */
export const deleteInsightNoteMutation = graphql`
  mutation deleteInsightNoteMutation($input: InsightNoteIdInput!, $connections: [ID!]!) {
    deleteInsightNote(input: $input) @deleteEdge(connections: $connections)
  }
`;
