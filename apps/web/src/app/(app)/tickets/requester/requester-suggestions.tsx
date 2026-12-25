'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { requesterSuggestionsPersonQuery as PersonQueryType } from '@/__generated__/requesterSuggestionsPersonQuery.graphql';
import { machineName } from '@/app/(app)/users/utils/primary-user-presentation';
import { ContentErrorBoundary } from '@/app/components/shared';
import {
  devicesSuggestionLine,
  devicesToSuggest,
  personToSuggest,
  type SuggestedDevice,
} from './primary-user-suggestion';
import type { PersonOption } from './requester-form';
import { RequesterHint } from './requester-hint';
import { usePickedDeviceUse } from './use-picked-device-use';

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

/** How many devices of the person are offered as buttons; the line says how many there are. */
const DEVICE_BUTTONS = 3;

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
    <RequesterHint>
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
    </RequesterHint>
  );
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
    <RequesterHint>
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
    </RequesterHint>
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
