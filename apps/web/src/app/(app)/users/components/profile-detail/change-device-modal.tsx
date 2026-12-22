'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  Autocomplete,
  Button,
  SearchInput,
  Tag,
  TruncateText,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { type ReactNode, useDeferredValue, useState } from 'react';
import { graphql } from 'react-relay';
import type { changeDeviceModalQuery as ChangeDeviceModalQueryType } from '@/__generated__/changeDeviceModalQuery.graphql';
import { ContentErrorBoundary, SectionLoadError, useRetryKey } from '@/app/components/shared';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { useStoreAndNetworkQuery } from '@/app/hooks/use-store-and-network-query';
import { machineName, spareLine } from '../../utils/primary-user-presentation';
import type { DeviceChange } from './use-primary-user-device';

/** The first page; a customer with more devices nobody has is narrowed by typing. */
const SPARES_LIMIT = 50;

/**
 * The devices a person can be given (CONTRACT.md 0.15 t6, `spareMachines`): the customer's devices with no primary
 * user, spares first, then the ones nobody decided on, each by name. A device that already has a primary user is never
 * offered (F132), nor a shared one.
 */
const changeDeviceModalQuery = graphql`
  query changeDeviceModalQuery($organizationId: ID!, $search: String, $first: Int!) {
    spareMachines(organizationId: $organizationId, search: $search, first: $first) {
      edges {
        node {
          id
          machineId
          nickname
          displayName
          hostname
          use
          spareSince
        }
      }
    }
  }
`;

/** The person's device the dialog was opened for: it goes back to spare when another one is assigned. */
export interface CurrentDevice {
  machineId: string;
  name: string;
}

export interface DeviceCustomer {
  organizationId: string;
  name: string;
}

function DeviceRow({
  name,
  line,
  trailing,
}: {
  name: string;
  line: string;
  /** The row's action (Assign, Clear) or its mark (Current). */
  trailing: ReactNode;
}) {
  return (
    <li className="flex min-w-0 items-center gap-[var(--spacing-system-s)] p-[var(--spacing-system-sf)]">
      <div className="flex min-w-0 flex-1 flex-col">
        <TruncateText>{name}</TruncateText>
        <TruncateText variant="h6" tone="secondary">
          {line}
        </TruncateText>
      </div>
      <div className="shrink-0">{trailing}</div>
    </li>
  );
}

const LIST_CLASSES =
  'flex max-h-[24rem] flex-col divide-y divide-ods-border overflow-y-auto rounded-md border border-ods-border bg-ods-card';

interface SpareListProps {
  organizationId: string;
  customerName: string;
  search: string;
  busy: boolean;
  onAssign: (machine: { machineId: string; name: string }) => void;
}

function SpareRows({ organizationId, customerName, search, busy, onAssign }: SpareListProps) {
  const retryKey = useRetryKey();
  const { spareMachines } = useStoreAndNetworkQuery<ChangeDeviceModalQueryType>(
    changeDeviceModalQuery,
    { organizationId, search: search || null, first: SPARES_LIMIT },
    { fetchKey: retryKey },
  );
  if (spareMachines.edges.length === 0) {
    return (
      <li className="p-[var(--spacing-system-m)] text-center text-ods-text-secondary text-h6">
        {search ? 'No spare device matches.' : 'No spare device.'}
      </li>
    );
  }
  return spareMachines.edges.map(({ node }) => {
    const name = machineName(node);
    return (
      <DeviceRow
        key={node.machineId}
        name={name}
        line={spareLine(node.use, node.spareSince, customerName)}
        trailing={
          <Button
            variant="outline"
            size="small"
            disabled={busy}
            onClick={() => onAssign({ machineId: node.machineId, name })}
            aria-label={`Assign ${name}`}
          >
            Assign
          </Button>
        }
      />
    );
  });
}

/** In a loading scope (its boundary's fallback) the list draws its loading rows and reads nothing. */
function SpareRowsBody(props: SpareListProps) {
  if (useLoadingScope()) {
    return <DeviceRow name="" line="" trailing={<Button variant="outline" size="small" loading disabled />} />;
  }
  return <SpareRows {...props} />;
}

/** The list's one boundary: the rows draw their own loading form in the scope it opens. */
function SpareList(props: SpareListProps) {
  return (
    <LoadingSuspense label="Loading spare devices">
      <SpareRowsBody {...props} />
    </LoadingSuspense>
  );
}

interface ChangeDeviceModalProps {
  person: { id: string; name: string };
  /** Null: the dialog adds a device; the person keeps the ones they have. */
  current: CurrentDevice | null;
  /** The person's customers; the first is the one asked first (the current device's, when the caller knows it). */
  customers: readonly DeviceCustomer[];
  busy: boolean;
  onChange: (change: DeviceChange) => void;
  onClose: () => void;
}

/**
 * Change on the user page (prototype tab 2, "Priya's Device"; F23, F129, F132): the person's device as it is now, the
 * customer's spare devices to assign instead (the old one goes back to spare in the same step), and No device to clear
 * it. Mounted only while open, so each opening starts from the person as they are now.
 */
export function ChangeDeviceModal({ person, current, customers, busy, onChange, onClose }: ChangeDeviceModalProps) {
  const [organizationId, setOrganizationId] = useState<string | null>(customers[0]?.organizationId ?? null);
  const customer = customers.find(item => item.organizationId === organizationId) ?? null;
  const [input, setInput] = useState('');
  const debounced = useDebounce(input.trim(), 300);
  // A new search re-suspends the list: deferred, it keeps the last answer until the next one lands.
  const search = useDeferredValue(debounced);

  return (
    <SimpleModal
      isOpen
      onClose={onClose}
      title={current ? `${person.name}'s Device` : `Add a Device for ${person.name}`}
      className="md:max-w-[600px]"
      contentClassName="flex flex-col gap-[var(--spacing-system-m)]"
      footer={
        <Button variant="outline" onClick={onClose} className="flex-1">
          Cancel
        </Button>
      }
    >
      <p className="text-ods-text-primary text-h4">
        {`The device where ${person.name} is the primary user. A ticket from it with nobody signed in names the device, not the person.`}
      </p>
      {customers.length > 1 && (
        <Autocomplete
          label="Customer"
          labelVariant="large"
          options={customers.map(item => ({ value: item.organizationId, label: item.name }))}
          value={organizationId}
          onChange={value => value && setOrganizationId(value)}
          placeholder="Select Customer"
        />
      )}
      <SearchInput value={input} onChange={setInput} placeholder="Search for Devices" showDropdown={false} />
      <ul className={LIST_CLASSES}>
        {current && (
          <DeviceRow
            name={current.name}
            line="Current · primary user"
            trailing={<Tag label="Current" variant="primary" />}
          />
        )}
        {customer ? (
          <ContentErrorBoundary
            fallback={retry => (
              <li className="p-[var(--spacing-system-sf)]">
                <SectionLoadError message="Couldn't read the spare devices." onRetry={retry} />
              </li>
            )}
          >
            <SpareList
              organizationId={customer.organizationId}
              customerName={customer.name}
              search={search}
              busy={busy}
              onAssign={machine =>
                onChange({
                  kind: 'assign',
                  machineId: machine.machineId,
                  deviceName: machine.name,
                  releaseMachineId: current?.machineId ?? null,
                })
              }
            />
          </ContentErrorBoundary>
        ) : (
          <li className="p-[var(--spacing-system-m)] text-center text-ods-text-secondary text-h6">
            This person is at no customer, so there is no spare device to offer.
          </li>
        )}
        {current && (
          <DeviceRow
            name="No device"
            line={`${current.name} goes back to spare.`}
            trailing={
              <Button
                variant="outline"
                size="small"
                disabled={busy}
                onClick={() => onChange({ kind: 'clear', machineId: current.machineId, deviceName: current.name })}
              >
                Clear
              </Button>
            }
          />
        )}
      </ul>
      <p className="text-ods-text-secondary text-h6">
        Recorded in Access changes. Your pick stays: the directory sync no longer changes it. A device that already has
        another primary user is not offered, nor is a shared one.
      </p>
    </SimpleModal>
  );
}
