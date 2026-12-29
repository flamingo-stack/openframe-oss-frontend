'use client';

import { Autocomplete, type AutocompleteOption, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { AddDeviceField } from './add-device-field';
import { ADD_DEVICE_LABEL, useAddDevice } from './use-add-device';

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
  /** The Device field's read, counted: a new one starts from an empty, loading list. */
  const [read, setRead] = useState(0);
  const readAgain = () => setRead(count => count + 1);
  const { add, adding } = useAddDevice(person, {
    onAdded: onClose,
    // The list is behind: the device it offered is taken or gone.
    onRefused: readAgain,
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
      <AddDeviceField
        key={`${customer?.organizationId}:${read}`}
        organizationId={customer?.organizationId ?? null}
        picked={picked}
        onPick={setPicked}
        onReload={readAgain}
        disabled={adding}
      />
    </SimpleModal>
  );
}
