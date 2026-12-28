'use client';
// Main's useCheckConnectionMutation, sent by the v1 pages while tenant-management-v2 is off: the schema then has no
// `DirectoryConnection.intune`, which main's selects. Deleted with the flag.

import { graphql } from 'react-relay';
import { useCheckConnection } from '../../consent/use-check-connection';

const checkMutationV1 = graphql`
  mutation useCheckConnectionV1Mutation($connectionId: ID!) {
    checkDirectoryConnection(connectionId: $connectionId) {
      connection {
        id
        connectedAt
        access {
          state
          capabilities
        }
        ...tenantConsentAlert_connection
        ...tenantConsentIssues_connection
      }
      userErrors {
        code
        message
      }
    }
  }
`;

/** `useCheckConnection` for the v1 pages. */
export function useCheckConnectionV1(connectionId: string | null) {
  return useCheckConnection(connectionId, checkMutationV1);
}
