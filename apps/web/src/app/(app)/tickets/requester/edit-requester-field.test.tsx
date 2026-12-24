'use no memo';
/**
 * Edit Ticket's Requester (17tkuw6hrej): the ticket's requester until another choice, which is all the form holds; once
 * the customer is another one, the outcome of `updateTicket`'s own rule (cleared when known to be elsewhere, kept
 * otherwise); a failed read costs only this field; nothing is drawn or read with the client identity gate off.
 */
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { type UseFormReturn, useForm } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateTicketFormData } from '../types/create-ticket.types';
import type { Ticket } from '../types/ticket.types';
import { ticketsQueryKeys } from '../utils/query-keys';
import { EditRequesterField } from './edit-requester-field';
import { type RequesterPick, useRequesterPick } from './requester-field';
import type { PersonOption } from './requester-form';
import type { TicketRequesterPerson } from './ticket-requester-query';

const env = vi.hoisted(() => ({
  gate: 'on' as 'on' | 'off' | 'loading',
  post: vi.fn(),
  /** The customers the saved person is at; null = the read fails. */
  customers: [] as string[] | null,
  profileReads: [] as unknown[],
}));

vi.mock('@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate', () => ({
  useClientIdentityGate: () => env.gate,
}));
vi.mock('@/lib/api-client', () => ({
  apiClient: { post: env.post, put: vi.fn(), get: vi.fn() },
  REQUEST_TIMEOUT_MS: 30_000,
}));
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useLazyLoadQuery: (_query: unknown, variables: unknown) => {
    env.profileReads.push(variables);
    if (!env.customers) throw new Error('profile failed');
    return { profile: { id: 'p-1', customers: env.customers.map(organizationId => ({ organizationId })) } };
  },
}));
vi.mock('./requester-picker', () => {
  function RequesterPicker({ value, error }: { value: PersonOption | null; error?: string }) {
    const state = useLoadingScope() ? 'loading' : (value?.label ?? 'nobody');
    return <div data-testid="picker">{[state, error].filter(Boolean).join(': ')}</div>;
  }
  function RequesterPickerFailed({ message, onRetry }: { message: string; onRetry?: () => void }) {
    return (
      <button type="button" onClick={onRetry}>
        {message}
      </button>
    );
  }
  return { RequesterPicker, RequesterPickerFailed };
});
vi.mock('./requester-suggestions', () => ({ RequesterSuggestions: () => null, PrimaryUserMismatch: () => null }));

const TICKET = { id: 't-1', organizationId: 'org-nw' } as Ticket;
const PRIYA: TicketRequesterPerson = {
  profileId: 'p-1',
  displayName: 'Priya Raman',
  jobTitle: null,
  email: null,
  phones: [],
};
const KAI: PersonOption = {
  value: 'p-kai',
  label: 'Kai Novak',
  customers: [{ organizationId: 'org-nw', name: 'Northwind' }],
};

function serve(requesterPerson: TicketRequesterPerson | null) {
  env.post.mockResolvedValue({
    ok: true,
    data: {
      data: {
        ticket: {
          id: 'g-1',
          ticketId: 't-1',
          organizationId: 'org-nw',
          requesterSource: requesterPerson && 'EMAIL_SENDER',
          requesterPerson,
        },
      },
    },
  });
}

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
let formHandle: UseFormReturn<CreateTicketFormData> | null = null;
let pickHandle: RequesterPick | null = null;

interface HarnessProps {
  organizationId?: string | null;
  ready?: boolean;
}

function Harness({ organizationId = 'org-nw', ready = true }: HarnessProps) {
  const form = useForm<CreateTicketFormData>({ defaultValues: { title: '' } });
  const requester = useRequesterPick(form, undefined);
  useEffect(() => {
    formHandle = form;
    pickHandle = requester;
  });
  return (
    <EditRequesterField
      form={form}
      organizationId={organizationId}
      requester={requester}
      ticket={TICKET}
      ready={ready}
    />
  );
}

async function render(props: HarnessProps = {}) {
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <Harness {...props} />
      </QueryClientProvider>,
    );
  });
  for (let tick = 0; tick < 5; tick += 1) {
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
  }
}

const field = () => container.querySelector('[data-testid="picker"]')?.textContent;

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  env.gate = 'on';
  env.customers = ['org-nw'];
  env.profileReads = [];
  env.post.mockReset();
  serve(PRIYA);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
  vi.restoreAllMocks();
});

describe('EditRequesterField', () => {
  it.each(['off', 'loading'] as const)('draws nothing and reads nothing while the gate is %s', async gate => {
    env.gate = gate;
    await render();

    expect(container.innerHTML).toBe('');
    expect(env.post).not.toHaveBeenCalled();
  });

  it('shows the ticket’s requester, the form holding no choice', async () => {
    await render();

    expect(field()).toBe('Priya Raman');
    expect(formHandle?.getValues('requesterId')).toBeUndefined();
    expect(env.profileReads).toEqual([]);
  });

  it('waits, in its loading form, until the form is seeded from the ticket', async () => {
    await render({ ready: false });
    expect(field()).toBe('loading');

    await render({ ready: true });
    expect(field()).toBe('Priya Raman');
  });

  it('waits for its own read rather than show the person an earlier page left in the cache', async () => {
    client.setQueryData(
      ticketsQueryKeys.requester('t-1'),
      { requesterPerson: { ...PRIYA, displayName: 'Old Person' } },
      { updatedAt: Date.now() - 5_000 },
    );
    let answer: () => void = () => {};
    const fresh = env.post.getMockImplementation();
    env.post.mockImplementation(async (...args) => {
      await new Promise<void>(resolve => {
        answer = resolve;
      });
      return fresh?.(...args);
    });
    await render();
    expect(field()).toBe('loading');

    await act(async () => answer());
    await render();
    expect(field()).toBe('Priya Raman');
  });

  it('says a failed read of its own, not the person an earlier page left in the cache', async () => {
    client.setQueryData(
      ticketsQueryKeys.requester('t-1'),
      { requesterPerson: { ...PRIYA, displayName: 'Old Person' } },
      { updatedAt: Date.now() - 5_000 },
    );
    env.post.mockResolvedValue({ ok: true, data: { errors: [{ message: 'down' }] } });
    await render();
    expect(container.textContent).toBe("Couldn't load the requester.");

    serve(PRIYA);
    await act(async () => container.querySelector('button')?.click());
    await render();
    expect(field()).toBe('Priya Raman');
  });

  it('keeps the person it read when a later read fails', async () => {
    await render();
    env.post.mockResolvedValue({ ok: true, data: { errors: [{ message: 'down' }] } });
    await act(async () => client.refetchQueries({ queryKey: ticketsQueryKeys.requester('t-1') }));
    await render();

    expect(field()).toBe('Priya Raman');
  });

  it('holds another person, or "No requester", once chosen', async () => {
    await render();
    await act(async () => pickHandle?.pick(KAI));
    expect(field()).toBe('Kai Novak');
    expect(formHandle?.getValues('requesterId')).toBe('p-kai');

    await act(async () => pickHandle?.pick(null));
    expect(field()).toBe('nobody');
    expect(formHandle?.getValues('requesterId')).toBeNull();
  });

  it('says a refusal at the field', async () => {
    await render();
    await act(async () => formHandle?.setError('requesterId', { message: 'Pick someone else.' }));

    expect(field()).toBe('Priya Raman: Pick someone else.');
  });

  it('shows nobody once the customer is one the person is not at, and them again back at their own', async () => {
    await render({ organizationId: 'org-ca' });
    expect(field()).toBe('nobody');
    expect(env.profileReads.at(-1)).toEqual({ personId: 'p-1' });
    expect(formHandle?.getValues('requesterId')).toBeUndefined();

    await render({ organizationId: 'org-nw' });
    expect(field()).toBe('Priya Raman');
  });

  it('keeps a person who is at the new customer too, or whose customers cannot be read', async () => {
    env.customers = ['org-nw', 'org-ca'];
    await render({ organizationId: 'org-ca' });
    expect(field()).toBe('Priya Raman');

    env.customers = null;
    await render({ organizationId: 'org-other' });
    expect(field()).toBe('Priya Raman');
  });

  it('goes back to the ticket’s requester when a customer change drops the person picked here', async () => {
    env.customers = ['org-nw', 'org-ca'];
    await render();
    await act(async () => pickHandle?.pick(KAI));
    await act(async () => pickHandle?.afterCustomerChange('org-ca'));
    await render({ organizationId: 'org-ca' });

    expect(field()).toBe('Priya Raman');
    expect(formHandle?.getValues('requesterId')).toBeUndefined();
  });

  it('keeps a removed contact’s stored name, whatever the customer: they have no profile to read', async () => {
    serve({ ...PRIYA, profileId: null, displayName: 'Tom Hale' });
    await render({ organizationId: 'org-ca' });

    expect(field()).toBe('Tom Hale');
    expect(env.profileReads).toEqual([]);
  });

  it('says the requester could not be read, with Retry, and holds no choice', async () => {
    env.post.mockResolvedValue({ ok: true, data: { errors: [{ message: 'down' }] } });
    await render();
    const retry = container.querySelector('button');
    expect(retry?.textContent).toBe("Couldn't load the requester.");
    expect(formHandle?.getValues('requesterId')).toBeUndefined();

    serve(PRIYA);
    await act(async () => retry?.click());
    await render();
    expect(field()).toBe('Priya Raman');
  });
});
