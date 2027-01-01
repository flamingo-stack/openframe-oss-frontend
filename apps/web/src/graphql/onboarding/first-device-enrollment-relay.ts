/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

/**
 * The newest machine and how far its enrollment has come - what the setup
 * wizard's "Deploy First Device" checklist polls while the admin runs the
 * install command, and what "You are ready to go" names.
 *
 * Newest by `lastSeen` (the enrollment stamps are not sortable), through
 * `devices` rather than `deviceFilters`: the latter is served from Pinot and
 * lags the stages by minutes.
 */
export const firstDeviceEnrollmentRelayQuery = graphql`
  query firstDeviceEnrollmentRelayQuery($filter: DeviceFilterInput, $sort: SortInput) {
    devices(first: 1, filter: $filter, sort: $sort) {
      edges {
        node {
          id
          machineId
          hostname
          displayName
          status
          # The checklist's LIVE tag: online right now.
          connectivity
          enrollment {
            registeredAt
            connectedAt
            inventoryConnectedAt
            ready
          }
        }
      }
    }
  }
`;
