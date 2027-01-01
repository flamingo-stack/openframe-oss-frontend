/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

/**
 * One row of the tenant-wide list: the session selection the device tab and the
 * recording page read (`sessionRecordingsApiService_session`), plus the device
 * it ran on and that device's customer, whose image is the CUSTOMER column's
 * logo. Shared by the paged list and the running-sessions poll, so a row reads
 * the same from either.
 */
export const tenantRemoteSessionsRelayRowFragment = graphql`
  fragment tenantRemoteSessionsRelay_row on RemoteSession @inline {
    ...sessionRecordingsApiService_session
    device {
      machineId
      displayName
      hostname
      ...sessionRecordingsApiService_deviceCustomer
    }
  }
`;

/**
 * The running sessions alone, polled to keep the list's LIVE rows current: the
 * list's filter with `recordingState: LIVE`, in the order the first page shows
 * them. Under LIVE the answer is the ACTIVE block only (at most 100, extra to
 * `first`, never paged; see `remoteSessions` in the schema), so no `first` is
 * passed: it would bound nothing.
 */
export const tenantRemoteSessionsRelayLiveQuery = graphql`
  query tenantRemoteSessionsRelayLiveQuery($filter: RemoteSessionFilter!) {
    remoteSessions(filter: $filter) {
      edges {
        node {
          ...tenantRemoteSessionsRelay_row
        }
      }
    }
  }
`;
