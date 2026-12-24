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
import { PrimaryUserMismatch, RequesterSuggestions } from './requester-suggestions';

export type TicketForm = UseFormReturn<CreateTicketFormData>;

/** What was chosen in the form's Requester field (17tkuw6e7w3, 17tkuw6hrej). */
export interface RequesterPick {
  /**
   * A person, null for "No requester", undefined while nothing was chosen: a new ticket then has none, an edited one
   * keeps the requester it has.
   */
  choice: PersonOption | null | undefined;
  pick: (person: PersonOption | null) => void;
  /** The customer changed: the person chosen here stays only while they are at the new customer (A8). */
  afterCustomerChange: (organizationId: string | null) => void;
}

/**
 * The requester the form holds, seeded by a prefill (New Ticket for this person). The form's value alone says what was
 * chosen, so a form reset takes the choice back on screen too; the state here only remembers the person behind the id.
 */
export function useRequesterPick(form: TicketForm, prefill: TicketPrefill | undefined): RequesterPick {
  const [person, setPerson] = useState<PersonOption | null>(() => requesterOfPrefill(prefill));
  const requesterId = useWatch({ control: form.control, name: 'requesterId' });
  const none = requesterId === undefined ? undefined : null;
  const choice = requesterId ? person : none;
  return {
    choice,
    pick: next => {
      setPerson(next);
      form.setValue('requesterId', next?.value ?? null);
      form.clearErrors('requesterId');
    },
    afterCustomerChange: organizationId => {
      if (!choice || requesterAfterCustomerChange(choice, organizationId)) return;
      form.setValue('requesterId', undefined);
      form.clearErrors('requesterId');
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
 * New ticket's Requester (17tkuw6e7w3, Figma 8.1): anyone in the Users list of the ticket's customer, a cell of the
 * form's field grid. Drawn while the client identity gate is on. The flag differs between environments, so an
 * unanswered gate draws nothing (a field that may then go would move the form), except for a person the page was opened
 * for: their link came from a screen the gate had shown, and the field keeps its place in its loading form. Under it, a
 * full row of the grid: the suggestions from the primary user of a device (17tkuw6e7w4).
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
  const picked = requester.choice ?? null;
  // loading-standard-ok(NOTHING_WHILE_LOADING): optional by a flag that differs between environments, no place to keep
  if (gate === 'off' || (gate === 'loading' && !picked)) return null;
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
    <>
      <LoadingWhen loading={gate === 'loading'} label="Loading the requester" className="min-w-0">
        <Controller
          name="requesterId"
          control={form.control}
          render={({ fieldState }) => (
            <RequesterPicker
              organizationId={organizationId}
              value={picked}
              onChange={person => choosePerson(person)}
              error={fieldState.error?.message}
            />
          )}
        />
      </LoadingWhen>
      {gate === 'on' && (
        <RequesterSuggestions
          requester={picked}
          organizationId={organizationId}
          deviceId={deviceId ?? null}
          onPickDevice={device => {
            form.setValue('deviceId', device.value);
            onDevicePicked(device);
          }}
          onPickPerson={person => choosePerson(person, { keepDevice: true })}
        />
      )}
    </>
  );
}

/** New ticket, under Device (Figma 8.2): the picked requester is not the picked device's primary user. */
export function RequesterMismatch({ form, requester }: Pick<RequesterFieldProps, 'form' | 'requester'>) {
  const gate = useClientIdentityGate();
  const deviceId = useWatch({ control: form.control, name: 'deviceId' });
  if (gate !== 'on' || !deviceId || !requester.choice) return null;
  return <PrimaryUserMismatch deviceId={deviceId} requester={requester.choice} />;
}
