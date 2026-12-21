'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { requesterSuggestionsDeviceQuery as DeviceQueryType } from '@/__generated__/requesterSuggestionsDeviceQuery.graphql';
import type { requesterSuggestionsPersonQuery as PersonQueryType } from '@/__generated__/requesterSuggestionsPersonQuery.graphql';
import { machineName } from '@/app/(app)/users/utils/primary-user-presentation';
import { ContentErrorBoundary } from '@/app/components/shared';
import { MachineUse } from '@/generated/schema-enums';
import { knownValue } from '@/lib/exhaustive-map';
import {
  devicesSuggestionLine,
  devicesToSuggest,
  mismatchWarning,
  type PickedDeviceUse,
  personToSuggest,
  type SuggestedDevice,
} from './primary-user-suggestion';
import type { PersonOption } from './requester-form';

/** The devices the picked person is the primary user of. `personId`, not `profileId`: the edge refuses the latter. */
const requesterSuggestionsPersonQuery = graphql`
  query requesterSuggestionsPersonQuery($personId: ID!) {
    profile(id: $personId) {
      id
      devices {
        machine {
          id
          machineId
          nickname
          displayName
          hostname
          organizationId
        }
      }
    }
  }
`;

/** What the picked device is to people: its primary user and whether it is shared. */
const requesterSuggestionsDeviceQuery = graphql`
  query requesterSuggestionsDeviceQuery($machineId: String!) {
    device(machineId: $machineId) {
      id
      machineId
      nickname
      displayName
      hostname
      use
      primaryUser {
        person {
          id
          displayName
          jobTitle
          email
          customers {
            organizationId
            name
          }
        }
      }
    }
  }
`;

/** How many devices of the person are offered as buttons; the line says how many there are. */
const DEVICE_BUTTONS = 3;

function Hint({ children, tone = 'secondary' }: { children: ReactNode; tone?: 'secondary' | 'warning' }) {
  return (
    <div
      role={tone === 'warning' ? 'status' : undefined}
      className={cn(
        'flex flex-wrap items-center gap-[var(--spacing-system-xs)] text-h6',
        tone === 'warning' ? 'text-ods-warning' : 'text-ods-text-secondary',
      )}
    >
      {children}
    </div>
  );
}

export interface SuggestionsProps {
  requester: PersonOption | null;
  organizationId: string | null;
  deviceId: string | null;
  /** Fill the Device field with one of the person's devices. */
  onPickDevice: (device: { value: string; label: string }) => void;
  /** Fill the Requester field with the device's primary user. */
  onPickPerson: (person: PersonOption) => void;
}

function PersonDevicesQuery({
  requester,
  organizationId,
  deviceId,
  onPickDevice,
}: SuggestionsProps & { requester: PersonOption }) {
  const { profile } = useLazyLoadQuery<PersonQueryType>(
    requesterSuggestionsPersonQuery,
    { personId: requester.value },
    { fetchPolicy: 'store-or-network' },
  );
  const devices: SuggestedDevice[] = (profile?.devices ?? []).map(({ machine }) => ({
    machineId: machine.machineId,
    name: machineName(machine),
    organizationId: machine.organizationId ?? null,
  }));
  const suggested = devicesToSuggest(devices, organizationId, deviceId);
  const line = devicesSuggestionLine(requester.label, suggested);
  if (!line) return null;
  return (
    <Hint>
      <span>{`Suggested device: ${line}`}</span>
      {suggested.slice(0, DEVICE_BUTTONS).map(device => (
        <Button
          key={device.machineId}
          type="button"
          variant="outline"
          size="small"
          onClick={() => onPickDevice({ value: device.machineId, label: device.name })}
          aria-label={`Use ${device.name} as the device`}
        >
          {device.name}
        </Button>
      ))}
    </Hint>
  );
}

function DevicePrimaryUserQuery({ requester, deviceId, onPickPerson }: SuggestionsProps & { deviceId: string }) {
  const { device } = useLazyLoadQuery<DeviceQueryType>(
    requesterSuggestionsDeviceQuery,
    { machineId: deviceId },
    { fetchPolicy: 'store-or-network' },
  );
  const person = device?.primaryUser?.person;
  const picked: PickedDeviceUse | null = device
    ? {
        name: machineName(device),
        use: knownValue(MachineUse, device.use),
        primaryUser: person
          ? {
              value: person.id,
              label: person.displayName,
              description: [person.jobTitle, person.email].filter(Boolean).join(' · ') || undefined,
              customers: person.customers.map(({ organizationId, name }) => ({ organizationId, name })),
            }
          : null,
      }
    : null;
  const suggestion = personToSuggest(picked, requester?.value);
  const warning = mismatchWarning(picked, requester);
  if (warning) return <Hint tone="warning">{warning}</Hint>;
  if (!suggestion || !picked) return null;
  return (
    <Hint>
      <span>{`Suggested requester: ${suggestion.label}, the primary user of ${picked.name}.`}</span>
      <Button
        type="button"
        variant="outline"
        size="small"
        onClick={() => onPickPerson(suggestion)}
        aria-label={`Use ${suggestion.label} as the requester`}
      >
        Use
      </Button>
    </Hint>
  );
}

/** A suggestion is a hint: while it is read the form shows nothing in its place (no room is kept for it). */
function PersonDevicesReader(props: SuggestionsProps & { requester: PersonOption }) {
  if (useLoadingScope()) return null;
  return <PersonDevicesQuery {...props} />;
}

function PersonDevices(props: SuggestionsProps & { requester: PersonOption }) {
  return (
    <LoadingSuspense label="Loading suggested devices">
      <PersonDevicesReader {...props} />
    </LoadingSuspense>
  );
}

function DevicePrimaryUserReader(props: SuggestionsProps & { deviceId: string }) {
  if (useLoadingScope()) return null;
  return <DevicePrimaryUserQuery {...props} />;
}

function DevicePrimaryUser(props: SuggestionsProps & { deviceId: string }) {
  return (
    <LoadingSuspense label="Loading the suggested requester">
      <DevicePrimaryUserReader {...props} />
    </LoadingSuspense>
  );
}

/**
 * Under the Requester field (prototype tab 9): the picked person's devices to use as the ticket's device, the picked
 * device's primary user to use as the requester, or a warning when the two disagree. Never blocks: the form sends
 * whatever is picked. Suggestions are buttons, not a silent fill, so nothing the technician picked changes by itself.
 *
 * TODO(FE question #6 and design): the prototype fills the Device field itself ("Suggested because NW-LT-0455 is
 * Priya's only device."); this offers it as a button until design says which.
 */
export function RequesterSuggestions(props: SuggestionsProps) {
  const { requester, deviceId } = props;
  // Each hint fails on its own, and quietly: a failed read only leaves its hint out.
  return (
    <>
      {requester && (
        <ContentErrorBoundary fallback={() => null}>
          <PersonDevices {...props} requester={requester} />
        </ContentErrorBoundary>
      )}
      {deviceId && (
        <ContentErrorBoundary fallback={() => null}>
          <DevicePrimaryUser {...props} deviceId={deviceId} />
        </ContentErrorBoundary>
      )}
    </>
  );
}
