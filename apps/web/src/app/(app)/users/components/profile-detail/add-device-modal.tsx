'use client';

import { Autocomplete, type AutocompleteOption, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { graphql } from 'react-relay';
import type { addDeviceModalQuery as AddDeviceModalQueryType } from '@/__generated__/addDeviceModalQuery.graphql';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { deviceModel, machineName } from '../../utils/primary-user-presentation';
import { ADD_DEVICE_LABEL, useAddDevice } from './use-add-device';

/** The first page; a customer with more devices nobody has is narrowed by typing. */
const DEVICES_LIMIT = 50;

/**
 * The devices a person can be given (CONTRACT.md 0.15 t6, `spareMachines`): the customer's devices with no primary
 * user. One that already has a primary user is never offered (F132), nor a shared one.
 */
const addDeviceModalQuery = graphql`
  query addDeviceModalQuery($organizationId: ID!, $search: String, $first: Int!, $list: Boolean!) {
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

export interface DeviceCustomer {
  organizationId: string;
  name: string;
}

interface AddDeviceModalProps {
  person: { id: string; name: string };
  /** The person's customers; with more than one, the window asks which first. */
  customers: readonly DeviceCustomer[];
  onClose: () => void;
}

/**
 * Add Device (Figma IAM, 6.1, 6.6): one of the customer's devices with no primary user. Mounted only while open, so
 * each opening starts empty and asks the devices anew.
 */
export function AddDeviceModal({ person, customers, onClose }: AddDeviceModalProps) {
  const [customer, setCustomer] = useState<DeviceCustomer | null>(customers.length === 1 ? customers[0] : null);
  const [picked, setPicked] = useState<AutocompleteOption | null>(null);
  const [input, setInput] = useState('');
  const search = useDebounce(input.trim(), 300);
  const { data, isLoading, refetch } = useNonSuspendingQuery<AddDeviceModalQueryType>(
    addDeviceModalQuery,
    { organizationId: customer?.organizationId ?? '', search: search || null, first: DEVICES_LIMIT, list: true },
    customer !== null,
    'network-only',
  );
  const options = customer
    ? (data.spareMachines?.edges ?? []).map(({ node }) => ({
        value: node.machineId,
        label: machineName(node),
        description: deviceModel(node),
      }))
    : [];
  const { add, adding } = useAddDevice(person, {
    onAdded: onClose,
    // The list is behind: the device it offered is taken or gone. A failed read keeps it.
    onRefused: () => void refetch().catch(() => {}),
  });

  return (
    <SimpleModal
      isOpen
      onClose={onClose}
      title={ADD_DEVICE_LABEL}
      className="md:max-w-[600px]"
      contentClassName="flex flex-col gap-[var(--spacing-system-l)]"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={adding} className="flex-1">
            Cancel
          </Button>
          <Button
            variant="accent"
            onClick={() => {
              if (picked) add({ machineId: picked.value, name: picked.label });
            }}
            disabled={!picked || adding}
            loading={adding}
            className="flex-1"
          >
            {ADD_DEVICE_LABEL}
          </Button>
        </>
      }
    >
      <p className="text-ods-text-primary text-h4">
        {`Pick any device at ${customer?.name ?? "the person's customer"} that has no primary user.`}
      </p>
      {customers.length > 1 && (
        <Autocomplete
          label="Customer"
          labelVariant="large"
          options={customers.map(item => ({ value: item.organizationId, label: item.name }))}
          value={customer?.organizationId ?? null}
          onChange={value => {
            setCustomer(customers.find(item => item.organizationId === value) ?? null);
            // The picked device is the other customer's.
            setPicked(null);
          }}
          placeholder="Select Customer"
          disabled={adding}
        />
      )}
      <Autocomplete
        label="Device"
        labelVariant="large"
        options={options}
        selectedOptions={picked ? [picked] : undefined}
        value={picked?.value ?? null}
        onChange={value => setPicked(options.find(option => option.value === value) ?? null)}
        onSearchChange={setInput}
        placeholder={customer ? 'Select Device' : 'Select Customer first'}
        loading={isLoading}
        noOptionsText={search ? 'No device matches.' : 'No device without a primary user.'}
        disabled={!customer || adding}
      />
    </SimpleModal>
  );
}
