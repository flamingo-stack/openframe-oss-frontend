/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

/**
 * Single script-execution query (v2). The schema has no `scriptExecution(id)`
 * field, so we resolve the node through the generic `node(id)` Relay entry point
 * and narrow to `ScriptExecution`. Feeds the execution-details page.
 */
export const scriptExecutionDetailRelayQuery = graphql`
  query scriptExecutionDetailRelayQuery($id: ID!) {
    node(id: $id) {
      ... on ScriptExecution {
        id
        executionId
        scriptId
        scriptName
        status
        # Why OpenFrame could not run the script, set only with FAILED: drawn under the status.
        failureReason
        # Backs the chip beside "Executed by", same as in the history lists.
        source
        privilegeLevel
        dispatchedAt
        statusChangedAt
        finishedAt
        executionTimeMs
        exitCode
        timedOut
        stdout
        stderr
        error
        machine {
          id
          machineId
          nickname
          hostname
          displayName
          timezone
          organization {
            id
            name
          }
        }
        initiator {
          id
          firstName
          lastName
          email
          status
          image {
            imageUrl
            hash
          }
        }
      }
    }
  }
`;
