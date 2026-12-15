'use client';

import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { graphql } from 'react-relay';
import type {
  useIncidentGroupDevicesQuery,
  useIncidentGroupDevicesQuery$data,
} from '@/__generated__/useIncidentGroupDevicesQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import type { AssignmentRef } from '@/components/assignments';

/** `CreateTicketInput.assignedDeviceIds` takes at most this many; a bigger incident sends its first ones. */
export const MAX_TICKET_DEVICES = 50;

/**
 * The most the API pages at once. A group holds one finding per device, but a
 * finding whose device no longer resolves is dropped, so the page reaches past the cap.
 */
const GROUP_INSIGHTS_PAGE_SIZE = 100;

// Oldest first: the device that opened the incident leads, and a group past the cap keeps its first devices.
const incidentGroupDevicesQuery = graphql`
  query useIncidentGroupDevicesQuery($groupId: String!, $first: Int!, $list: Boolean!) {
    insights(filter: { insightGroupIds: [$groupId] }, sort: { field: DETECTED_AT, direction: ASC }, first: $first)
      @include(if: $list) {
      edges {
        node {
          machine {
            id
            nickname
            displayName
            hostname
          }
        }
      }
    }
  }
`;

type GroupInsightEdges = NonNullable<useIncidentGroupDevicesQuery$data['insights']>['edges'];

/**
 * The incident's devices as Assigned Devices rows, in the order their findings
 * were detected, at most `MAX_TICKET_DEVICES`. The id is the global `Machine.id`,
 * the value the device picker gives a row, so a device picked by hand and the
 * same device from the incident are one row. A finding whose device no longer
 * resolves has nothing to assign and is left out.
 */
function toIncidentDeviceRefs(edges: GroupInsightEdges): AssignmentRef[] {
  return edges
    .flatMap(({ node }) => (node.machine ? [node.machine] : []))
    .slice(0, MAX_TICKET_DEVICES)
    .map(({ id, nickname, displayName, hostname }) => ({
      id,
      label: getDeviceName({ nickname, displayName, hostname }) || id,
    }));
}

interface IncidentGroupDevices {
  /** The devices, once answered; null before the answer, without a group, or when the read failed. */
  devices: AssignmentRef[] | null;
  isLoading: boolean;
  /** The read was sent and failed: the form says so and saves without the devices. */
  failed: boolean;
}

/**
 * The devices of the incident group a new ticket is filed from (`CreateTicketInput.assignedDeviceIds`).
 * Never suspends: the ticket form is on screen while they load (see `useNonSuspendingQuery`). Asked of
 * the server on every visit: the answer becomes the ticket's related devices, and an incident gains
 * devices while it is open.
 */
export function useIncidentGroupDevices(groupId: string | undefined): IncidentGroupDevices {
  const enabled = !!groupId;
  const { data, isLoading } = useNonSuspendingQuery<useIncidentGroupDevicesQuery>(
    incidentGroupDevicesQuery,
    { groupId: groupId ?? '', first: GROUP_INSIGHTS_PAGE_SIZE, list: true },
    enabled,
    'network-only',
  );
  // Read with `list: false` until an answer lands, so a settled read without `insights` is a failed one.
  const insights = enabled && !isLoading ? data.insights : null;
  return {
    devices: insights ? toIncidentDeviceRefs(insights.edges) : null,
    isLoading,
    failed: enabled && !isLoading && !insights,
  };
}
