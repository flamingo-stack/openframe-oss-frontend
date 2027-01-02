/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { graphql } from 'react-relay';

/**
 * Step 1 of the device field ladder — what a row of `DevicesTableBody` draws:
 * the device name + icon, its customer, status and last-seen, plus the tags the
 * Device Tags filter narrows over.
 *
 * The narrowest step exists for `assignedDevices` (`scheduleDevicesTabQuery` in `schedule-devices-tab.tsx`):
 * that field resolves per machine and has timed out once on test-dev, so the
 * schedule's Assigned Devices tab selects a row and nothing more. Everything
 * heavier lives in the steps above — see [deviceSelectorFields_machine] and
 * [deviceFields_machine], each of which spreads the step below it, so a caller
 * picks a depth instead of hand-listing fields and hoping they match the
 * transform.
 *
 * `@inline` because the consumer is `machineRowToDevice`, a plain function that
 * flattens a row into the `Device` the shared tables render — not a component.
 */
export const deviceRowFieldsFragment = graphql`
  fragment deviceRowFields_machine on Machine @inline {
    id
    machineId
    # The DEVICE column's name. getDeviceName resolves it as
    # nickname -> displayName -> hostname, so all three sit on the narrowest
    # step: every list draws that name, including the ones that can afford
    # nothing above this step.
    hostname
    displayName
    nickname
    # type picks the DEVICE column's row icon; lastSeen is the line under the
    # status tag.
    osType
    # status is the lifecycle tag; connectivity is the DEVICE column's icon (online / offline right now).
    status
    connectivity
    lastSeen
    type
    # The CUSTOMER column: logo + name. A per-machine fan-out, and the reason
    # this step is as small as it is.
    organization {
      id
      organizationId
      name
      image {
        imageUrl
        hash
      }
    }
    # Feeds the "Device Tags" filter, which narrows client-side over the pages
    # loaded so far. Selected whole here rather than split across the ladder: a
    # field selected at two steps lands in two separate $data types, and a tag
    # assembled from both halves would have to be zipped back together by index.
    # tagAssignments, not the deprecated tags: tags carries this device's values
    # under the tag definition's id, so Relay merged every device sharing a tag
    # into one record. A MachineTag has an id per (device, tag); the definition
    # sits under tag.
    tagAssignments {
      id
      values
      taggedAt
      tag {
        id
        key
        description
        color
      }
    }
  }
`;
