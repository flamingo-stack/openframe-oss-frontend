'use client';
'use no memo';

import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { Controller, type UseFormReturn, useWatch } from 'react-hook-form';
import type { TicketPrefill } from '@/lib/routes';
import { useClientIdentityGate } from '../../cloud-tenant-management/components/shared/use-tenant-management-gate';
import type { CreateTicketFormData } from '../types/create-ticket.types';
import {
  customerOfPickedPerson,
  type PersonOption,
  requesterAfterCustomerChange,
  requesterOfPrefill,
} from './requester-form';
import { RequesterPicker } from './requester-picker';
import { RequesterSuggestions } from './requester-suggestions';

type TicketForm = UseFormReturn<CreateTicketFormData>;

/** The person picked on New ticket, with the label they were picked by (17tkuw6e7w3). */
export interface RequesterPick {
  picked: PersonOption | null;
  pick: (person: PersonOption | null) => void;
  /** The customer changed: the requester stays only while they are at the new customer (A8). */
  afterCustomerChange: (organizationId: string | null) => void;
}

/** The requester the form holds, seeded by a prefill (New Ticket for this person). */
export function useRequesterPick(form: TicketForm, prefill: TicketPrefill | undefined): RequesterPick {
  const [picked, setPicked] = useState<PersonOption | null>(() => requesterOfPrefill(prefill));
  const pick = (person: PersonOption | null) => {
    setPicked(person);
    form.setValue('requesterId', person?.value ?? null);
    form.clearErrors('requesterId');
  };
  return {
    picked,
    pick,
    afterCustomerChange: organizationId => {
      const kept = requesterAfterCustomerChange(picked, organizationId);
      if (kept !== picked) pick(kept);
    },
  };
}

interface RequesterFieldProps {
  form: TicketForm;
  organizationId: string | null;
  requester: RequesterPick;
  /** A ticket with no customer yet takes the picked person's, when they are at exactly one: the form shows it. */
  onCustomerPicked: (customer: { organizationId: string; name: string }) => void;
  /** One of the person's devices was taken as the ticket's device (17tkuw6e7w4): the form pins its label. */
  onDevicePicked: (device: { value: string; label: string }) => void;
}

/**
 * New ticket's Requester (17tkuw6e7w3, prototype tab 9): anyone in the Users list of the ticket's customer. Drawn while
 * the client identity gate is on. The flag differs between environments, so an unanswered gate draws nothing (a field
 * that may then go would move the form), except for a person the page was opened for: their link came from a screen the
 * gate had shown, and the field keeps its place in its loading form. Editing changes the requester on the ticket page
 * instead. Under it, the suggestions from the primary user of a device (17tkuw6e7w4): the person's devices, the
 * device's primary user, or a mismatch warning.
 */
export function RequesterField({
  form,
  organizationId,
  requester,
  onCustomerPicked,
  onDevicePicked,
}: RequesterFieldProps) {
  const gate = useClientIdentityGate();
  const deviceId = useWatch({ control: form.control, name: 'deviceId' });
  // loading-standard-ok(NOTHING_WHILE_LOADING): optional by a flag that differs between environments, no place to keep
  if (gate === 'off' || (gate === 'loading' && !requester.picked)) return null;
  // `keepDevice`: the person came from the picked device (its primary user), so the device stays even when the person
  // brings the ticket its customer (a prefill with a device and no customer).
  const choosePerson = (person: PersonOption | null, { keepDevice = false } = {}) => {
    requester.pick(person);
    const customer = customerOfPickedPerson(person, organizationId);
    if (!customer) return;
    form.setValue('organizationId', customer.organizationId);
    if (!keepDevice) form.setValue('deviceId', null);
    onCustomerPicked(customer);
  };
  return (
    <LoadingWhen
      loading={gate === 'loading'}
      label="Loading the requester"
      className="grid grid-cols-1 gap-[var(--spacing-system-lf)] content-lg:grid-cols-2"
    >
      <Controller
        name="requesterId"
        control={form.control}
        render={({ fieldState }) => (
          <div className="flex flex-col gap-[var(--spacing-system-xsf)]">
            <RequesterPicker
              organizationId={organizationId}
              value={requester.picked}
              onChange={person => choosePerson(person)}
              error={fieldState.error?.message}
            />
            {/* The picker draws its error in the hint's place: both at once overlap (seen live, 18 Dec). */}
            {!fieldState.error && (
              <p className="text-ods-text-secondary text-h6">Anyone in the Users list of the ticket&apos;s customer.</p>
            )}
            {gate === 'on' && (
              <RequesterSuggestions
                requester={requester.picked}
                organizationId={organizationId}
                deviceId={deviceId ?? null}
                onPickDevice={device => {
                  form.setValue('deviceId', device.value);
                  onDevicePicked(device);
                }}
                onPickPerson={person => choosePerson(person, { keepDevice: true })}
              />
            )}
          </div>
        )}
      />
    </LoadingWhen>
  );
}
