'use client';

import { Autocomplete, type AutocompleteOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { graphql } from 'react-relay';
import type { addDeviceFieldQuery as AddDeviceFieldQueryType } from '@/__generated__/addDeviceFieldQuery.graphql';
import { SectionLoadError } from '@/app/components/shared';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { deviceModel, machineName } from '../../utils/primary-user-presentation';

/** The first page; a customer with more devices nobody has is narrowed by typing. */
const DEVICES_LIMIT = 50;

/**
 * The devices a person can be given (CONTRACT.md 0.15 t6, `spareMachines`): the customer's devices with no primary
 * user. One that already has a primary user is never offered (F132), nor a shared one.
 */
const addDeviceFieldQuery = graphql`
  query addDeviceFieldQuery($organizationId: ID!, $search: String, $first: Int!, $list: Boolean!) {
    spareMachines(organizationId: $organizationId, search: $search, first: $first) @include(if: $list) {
      edges {
        node {
          id
          machineId
          nickname
          displayName
          hostname
          manufacturer
          model
        }
      }
    }
  }
`;

interface AddDeviceFieldProps {
  /** The customer whose devices are offered; null until one is picked. */
  organizationId: string | null;
  picked: AutocompleteOption | null;
  onPick: (device: AutocompleteOption | null) => void;
  /** Reads the devices anew after a failed read: the host mounts the field again. */
  onReload: () => void;
  disabled: boolean;
}

/**
 * The Device field of Add Device, with its read. The read keeps its last answer on screen until the next one lands, and
 * for good when that one fails, so the host keys the field by the customer: another customer's devices are never
 * offered.
 */
export function AddDeviceField({ organizationId, picked, onPick, onReload, disabled }: AddDeviceFieldProps) {
  const [input, setInput] = useState('');
  const search = useDebounce(input.trim(), 300);
  const { data, isLoading } = useNonSuspendingQuery<AddDeviceFieldQueryType>(
    addDeviceFieldQuery,
    { organizationId: organizationId ?? '', search: search || null, first: DEVICES_LIMIT, list: true },
    organizationId !== null,
    'network-only',
  );
  const options = (data.spareMachines?.edges ?? []).map(({ node }) => ({
    value: node.machineId,
    label: machineName(node),
    description: deviceModel(node),
  }));
  // Nothing to list and nothing on its way: the read failed, which is not "no device".
  const failed = organizationId !== null && !isLoading && !data.spareMachines;

  return (
    <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
      <Autocomplete
        label="Device"
        labelVariant="large"
        options={options}
        selectedOptions={picked ? [picked] : undefined}
        value={picked?.value ?? null}
        onChange={value => onPick(options.find(option => option.value === value) ?? null)}
        onSearchChange={setInput}
        placeholder={organizationId ? 'Select Device' : 'Select Customer first'}
        loading={isLoading}
        noOptionsText={search ? 'No device matches.' : 'No device without a primary user.'}
        disabled={!organizationId || failed || disabled}
      />
      {failed && <SectionLoadError message="Couldn't load the devices." onRetry={onReload} />}
    </div>
  );
}
