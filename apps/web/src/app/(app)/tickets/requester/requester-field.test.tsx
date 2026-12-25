'use no memo';
/**
 * New ticket's Requester (17tkuw6e7w3, 17tkuw6hrej): drawn only with the client identity gate on (unanswered, only for a
 * person the page was opened for); a refusal is said at the field; a customer change drops a person who is not there;
 * the mismatch warning asks only once a device and a requester are picked.
 */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { type UseFormReturn, useForm } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TicketPrefill } from '@/lib/routes';
import type { CreateTicketFormData } from '../types/create-ticket.types';
import { RequesterField, type RequesterPick, useRequesterPick } from './requester-field';
import type { PersonOption } from './requester-form';
import { RequesterMismatch } from './requester-mismatch';

const gate = vi.hoisted(() => ({ value: 'on' as 'on' | 'off' | 'loading' }));

vi.mock('@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate', () => ({
  useClientIdentityGate: () => gate.value,
}));
vi.mock('./requester-picker', () => ({
  RequesterPicker: ({ value, error }: { value: PersonOption | null; error?: string }) => (
    <div data-testid="picker">{[value?.label ?? 'nobody', error].filter(Boolean).join(': ')}</div>
  ),
}));
const suggestions = vi.hoisted(() => ({ onPickPerson: null as ((person: PersonOption) => void) | null }));
vi.mock('./requester-suggestions', () => ({
  RequesterSuggestions: ({ onPickPerson }: { onPickPerson: (person: PersonOption) => void }) => {
    suggestions.onPickPerson = onPickPerson;
    return <div data-testid="suggestions" />;
  },
}));
vi.mock('./primary-user-mismatch', () => ({
  PrimaryUserMismatch: ({ deviceId, requester }: { deviceId: string; requester: PersonOption }) => (
    <div data-testid="mismatch">{`${deviceId}: ${requester.label}`}</div>
  ),
}));

const PRIYA: PersonOption = {
  value: 'p-priya',
  label: 'Priya Shah',
  customers: [{ organizationId: 'org-nw', name: 'Northwind Logistics' }],
};

let container: HTMLDivElement;
let root: Root;
let formHandle: UseFormReturn<CreateTicketFormData> | null = null;
let pickHandle: RequesterPick | null = null;
/** The ticket the form starts as: a customer, or (an incident's prefill) only a device. */
let start: { organizationId: string | null; deviceId: string | null } = { organizationId: 'o-1', deviceId: null };

function Harness({ prefill }: { prefill?: TicketPrefill }) {
  const form = useForm<CreateTicketFormData>({
    defaultValues: { title: '', requesterId: prefill?.requesterId, deviceId: start.deviceId },
  });
  const requester = useRequesterPick(form, prefill);
  useEffect(() => {
    formHandle = form;
    pickHandle = requester;
  });
  return (
    <>
      <RequesterMismatch form={form} requester={requester} />
      <RequesterField
        form={form}
        organizationId={start.organizationId}
        requester={requester}
        onCustomerPicked={() => {}}
        onDevicePicked={() => {}}
      />
    </>
  );
}

const drawn = (testId: string) => container.querySelector(`[data-testid="${testId}"]`)?.textContent;

async function render(prefill?: TicketPrefill) {
  await act(async () => {
    root.render(<Harness prefill={prefill} />);
  });
}

beforeEach(() => {
  gate.value = 'on';
  start = { organizationId: 'o-1', deviceId: null };
  suggestions.onPickPerson = null;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  formHandle = null;
  pickHandle = null;
});

describe('RequesterField', () => {
  it('draws the picker while the gate is on, with nobody picked', async () => {
    await render();

    expect(drawn('picker')).toBe('nobody');
    expect(formHandle?.getValues('requesterId')).toBeUndefined();
  });

  it('draws nothing while the gate is off', async () => {
    gate.value = 'off';
    await render();

    expect(container.textContent).toBe('');
  });

  it('draws nothing while the gate has not answered: where it is off the field would go again', async () => {
    gate.value = 'loading';
    await render();

    expect(container.innerHTML).toBe('');
  });

  it('keeps its place, in a loading scope, for a person the page was opened for', async () => {
    gate.value = 'loading';
    await render({ requesterId: 'p-1', requesterName: 'Priya Raman' });

    expect(container.querySelector('[data-testid="picker"]')).not.toBeNull();
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('says a refusal at the field until another choice is made', async () => {
    await render();
    await act(async () => {
      formHandle?.setError('requesterId', { message: 'This person is no longer in the Users list.' });
    });
    expect(drawn('picker')).toBe('nobody: This person is no longer in the Users list.');

    await act(async () => pickHandle?.pick(PRIYA));
    expect(drawn('picker')).toBe('Priya Shah');
  });

  it('keeps the device when its primary user is taken as the requester, though the person brings the customer', async () => {
    start = { organizationId: null, deviceId: 'm-1' };
    await render();
    await act(async () => suggestions.onPickPerson?.(PRIYA));

    expect(formHandle?.getValues('requesterId')).toBe('p-priya');
    expect(formHandle?.getValues('organizationId')).toBe('org-nw');
    expect(formHandle?.getValues('deviceId')).toBe('m-1');
  });

  it('keeps the person through a change to a customer they are at, and drops them at another', async () => {
    await render({ requesterId: 'p-priya', requesterName: 'Priya Shah', organizationId: 'org-nw' });
    expect(drawn('picker')).toBe('Priya Shah');

    await act(async () => pickHandle?.afterCustomerChange('org-nw'));
    expect(formHandle?.getValues('requesterId')).toBe('p-priya');

    await act(async () => pickHandle?.afterCustomerChange('org-other'));
    expect(drawn('picker')).toBe('nobody');
    expect(formHandle?.getValues('requesterId')).toBeUndefined();
  });

  it('keeps "No requester" through a customer change', async () => {
    await render();
    await act(async () => pickHandle?.pick(null));
    await act(async () => pickHandle?.afterCustomerChange('org-other'));

    expect(formHandle?.getValues('requesterId')).toBeNull();
  });

  it('checks the device’s primary user only once a device and a requester are picked, and only with the gate on', async () => {
    start = { organizationId: 'org-nw', deviceId: 'm-1' };
    await render();
    expect(drawn('mismatch')).toBeUndefined();

    await act(async () => pickHandle?.pick(PRIYA));
    expect(drawn('mismatch')).toBe('m-1: Priya Shah');

    gate.value = 'off';
    await render();
    expect(container.textContent).toBe('');
  });
});
