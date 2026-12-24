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
import { toPersonOption } from './person-option';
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
          ...personOption_person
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
        // A suggestion takes a full row of the form's field grid; the warning stands in its field's own cell.
        tone === 'warning' ? 'text-ods-warning' : 'col-span-full text-ods-text-secondary',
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

function usePickedDeviceUse(deviceId: string): PickedDeviceUse | null {
  const { device } = useLazyLoadQuery<DeviceQueryType>(
    requesterSuggestionsDeviceQuery,
    { machineId: deviceId },
    { fetchPolicy: 'store-or-network' },
  );
  if (!device) return null;
  return {
    name: machineName(device),
    use: knownValue(MachineUse, device.use),
    primaryUser: device.primaryUser ? toPersonOption(device.primaryUser.person) : null,
  };
}

interface PrimaryUserSuggestionProps {
  deviceId: string;
  onPickPerson: (person: PersonOption) => void;
}

function PrimaryUserSuggestionQuery({ deviceId, onPickPerson }: PrimaryUserSuggestionProps) {
  const picked = usePickedDeviceUse(deviceId);
  const suggestion = personToSuggest(picked);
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

function PrimaryUserSuggestionReader(props: PrimaryUserSuggestionProps) {
  if (useLoadingScope()) return null;
  return <PrimaryUserSuggestionQuery {...props} />;
}

function PrimaryUserSuggestion(props: PrimaryUserSuggestionProps) {
  return (
    <LoadingSuspense label="Loading the suggested requester">
      <PrimaryUserSuggestionReader {...props} />
    </LoadingSuspense>
  );
}

interface PrimaryUserMismatchProps {
  deviceId: string;
  requester: PersonOption;
}

function PrimaryUserMismatchQuery({ deviceId, requester }: PrimaryUserMismatchProps) {
  const warning = mismatchWarning(usePickedDeviceUse(deviceId), requester);
  return warning ? <Hint tone="warning">{warning}</Hint> : null;
}

function PrimaryUserMismatchReader(props: PrimaryUserMismatchProps) {
  if (useLoadingScope()) return null;
  return <PrimaryUserMismatchQuery {...props} />;
}

function PrimaryUserMismatchRead(props: PrimaryUserMismatchProps) {
  return (
    <LoadingSuspense label="Loading the device's primary user">
      <PrimaryUserMismatchReader {...props} />
    </LoadingSuspense>
  );
}

/** Under Device (Figma 8.2): its primary user is someone else than the requester. Only a warning, Save works. */
export function PrimaryUserMismatch(props: PrimaryUserMismatchProps) {
  return (
    <ContentErrorBoundary fallback={() => null}>
      <PrimaryUserMismatchRead {...props} />
    </ContentErrorBoundary>
  );
}

/**
 * Under the Requester field (prototype tab 9): the picked person's devices to use as the ticket's device, or, while no
 * requester is picked, the picked device's primary user to use as one. Never blocks: the form sends whatever is picked.
 * Suggestions are buttons, not a silent fill, so nothing the technician picked changes by itself.
 *
 * TODO(17tkuw6hrej, design): Figma 8.1 fills the other field itself, with a line under Device ("Suggested: Priya Raman
 * is its primary user."); this offers it as a button until design says which.
 */
export function RequesterSuggestions(props: SuggestionsProps) {
  const { requester, deviceId, onPickPerson } = props;
  // Each hint fails on its own, and quietly: a failed read only leaves its hint out.
  return (
    <>
      {requester && (
        <ContentErrorBoundary fallback={() => null}>
          <PersonDevices {...props} requester={requester} />
        </ContentErrorBoundary>
      )}
      {deviceId && !requester && (
        <ContentErrorBoundary fallback={() => null}>
          <PrimaryUserSuggestion deviceId={deviceId} onPickPerson={onPickPerson} />
        </ContentErrorBoundary>
      )}
    </>
  );
}
