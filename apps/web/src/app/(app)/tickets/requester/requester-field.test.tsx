'use no memo';
/**
 * New ticket's Requester (17tkuw6e7w3): drawn only with the client identity gate on (unanswered, only for a person the
 * page was opened for), and its hint gives way to a
 * refusal, which the picker draws in the hint's place (both at once overlapped, seen live on 18 Dec).
 */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { type UseFormReturn, useForm } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TicketPrefill } from '@/lib/routes';
import type { CreateTicketFormData } from '../types/create-ticket.types';
import { RequesterField, useRequesterPick } from './requester-field';
import type { PersonOption } from './requester-form';

const gate = vi.hoisted(() => ({ value: 'on' as 'on' | 'off' | 'loading' }));

vi.mock('@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate', () => ({
  useClientIdentityGate: () => gate.value,
}));
vi.mock('./requester-picker', () => ({
  RequesterPicker: ({ error }: { error?: string }) => <div data-testid="picker">{error}</div>,
}));
const suggestions = vi.hoisted(() => ({ onPickPerson: null as ((person: PersonOption) => void) | null }));
vi.mock('./requester-suggestions', () => ({
  RequesterSuggestions: ({ onPickPerson }: { onPickPerson: (person: PersonOption) => void }) => {
    suggestions.onPickPerson = onPickPerson;
    return <div data-testid="suggestions" />;
  },
}));

const HINT = "Anyone in the Users list of the ticket's customer.";

let container: HTMLDivElement;
let root: Root;
let formHandle: UseFormReturn<CreateTicketFormData> | null = null;
/** The ticket the form starts as: a customer, or (an incident's prefill) only a device. */
let start: { organizationId: string | null; deviceId: string | null } = { organizationId: 'o-1', deviceId: null };

function Harness({ prefill }: { prefill?: TicketPrefill }) {
  const form = useForm<CreateTicketFormData>({
    defaultValues: { title: '', requesterId: null, deviceId: start.deviceId },
  });
  const requester = useRequesterPick(form, prefill);
  useEffect(() => {
    formHandle = form;
  }, [form]);
  return (
    <RequesterField
      form={form}
      organizationId={start.organizationId}
      requester={requester}
      onCustomerPicked={() => {}}
      onDevicePicked={() => {}}
    />
  );
}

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
});

describe('RequesterField', () => {
  it('draws the picker and its hint while the gate is on', async () => {
    await render();

    expect(container.querySelector('[data-testid="picker"]')).not.toBeNull();
    expect(container.textContent).toContain(HINT);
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

  it('shows a refusal in the hint’s place, and the hint again once it clears', async () => {
    await render();
    await act(async () => {
      formHandle?.setError('requesterId', {
        message: 'This person is no longer in the Users list. Pick someone else.',
      });
    });

    expect(container.textContent).toContain('This person is no longer in the Users list.');
    expect(container.textContent).not.toContain(HINT);

    await act(async () => {
      formHandle?.clearErrors('requesterId');
    });
    expect(container.textContent).toContain(HINT);
  });

  it('keeps the device when its primary user is taken as the requester, though the person brings the customer', async () => {
    start = { organizationId: null, deviceId: 'm-1' };
    await render();

    const priya: PersonOption = {
      value: 'p-priya',
      label: 'Priya Shah',
      customers: [{ organizationId: 'org-nw', name: 'Northwind Logistics' }],
    };
    await act(async () => suggestions.onPickPerson?.(priya));

    expect(formHandle?.getValues('requesterId')).toBe('p-priya');
    expect(formHandle?.getValues('organizationId')).toBe('org-nw');
    expect(formHandle?.getValues('deviceId')).toBe('m-1');
  });
});
