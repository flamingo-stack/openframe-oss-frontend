/**
 * What Save does with a form that breaks its limits: create keeps the API's 5,000 characters for a description, edit
 * has none (an email ticket's description can be longer), and a form that cannot be saved says why. An edit sends the
 * assignee and the requester only when they were changed, and clears the requester only after the update is in.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import { useCreateTicketForm } from './use-create-ticket-form';

const { post, toast, TICKET } = vi.hoisted(() => ({
  post: vi.fn(),
  toast: vi.fn(),
  TICKET: {
    id: 't1',
    ticketNumber: 1,
    title: 'Original title',
    description: 'd'.repeat(6_000),
    status: 'ACTIVE',
    statusDefinition: { id: 's1', name: 'Open', color: '#000', kind: 'CUSTOM' },
    availableTransitions: [],
    owner: { type: 'ADMIN', userId: 'u1' },
    creationSource: 'EMAIL',
    tags: [],
    attachments: [],
    notes: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
}));

/** Whether the signed-in person is limited to some customers (RBAC customer scope, CU-17tkuw6b742). */
const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast }) }));

// The barrels drag the pickers (and their Relay `graphql` tags) in: see use-create-ticket-form.prefill.test.tsx.
vi.mock('@/app/components/shared/tags', () => vi.importActual('@/app/components/shared/tags/optimistic-tag-id'));
vi.mock('@/components/assignments', async () => {
  const schema = await vi.importActual('@/components/assignments/schema');
  const targetIds = await vi.importActual('@/components/assignments/assigned-target-ids');
  return {
    ...schema,
    ...targetIds,
    useAssignedItems: () => ({ value: {}, isReady: true, isLoading: false }),
    useApplyAssignmentsDiff: () => ({ mutateAsync: vi.fn() }),
  };
});
// Its Relay `graphql` tag needs the Babel transform; a ticket filed from no incident group asks for no devices.
vi.mock('./use-incident-group-devices', () => ({
  useIncidentGroupDevices: () => ({ devices: null, isLoading: false, failed: false }),
}));
vi.mock('@/lib/api-client', () => ({ apiClient: { post, get: vi.fn(async () => ({ ok: true, data: {} })) } }));

interface GraphQlBody {
  query?: string;
  variables?: { input?: Record<string, unknown> };
}

const seen = { hook: null as ReturnType<typeof useCreateTicketForm> | null };

function Harness({ ticketId }: { ticketId: string | null }) {
  const result = useCreateTicketForm({ ticketId });
  useEffect(() => {
    seen.hook = result;
  });
  return null;
}

function current() {
  if (!seen.hook) throw new Error('Harness has not rendered');
  return seen.hook;
}

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

async function settle() {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 30));
  });
}

async function open(ticketId: string | null) {
  act(() => {
    root.render(
      <QueryClientProvider client={client}>
        <Harness ticketId={ticketId} />
      </QueryClientProvider>,
    );
  });
  await settle();
}

async function save() {
  await act(async () => {
    await current().handleSave();
  });
  await settle();
}

type TicketWrite = 'createTicket' | 'updateTicket' | 'assignTicket' | 'unassignTicket' | 'unlinkRequesterFromTicket';

/** The ticket writes, in the order they were sent. */
const writes = () =>
  post.mock.calls
    .map(([, body]) => /^\s*mutation \w+\([^)]*\) \{\s*(\w+)\(/.exec((body as GraphQlBody).query ?? '')?.[1])
    .filter(Boolean);

/** The inputs posted to one ticket mutation. */
const inputsOf = (mutation: TicketWrite) =>
  post.mock.calls
    .map(([, body]) => body as GraphQlBody)
    .filter(body => body.query?.includes(`${mutation}(`))
    .map(body => body.variables?.input);

const ticketReads = () =>
  post.mock.calls.filter(([, body]) => (body as GraphQlBody).query?.includes('query GetTicket')).length;

/** The ticket the edit form reads, and what `updateTicket` refuses with. */
let ticketAnswer: typeof TICKET & { assignedTo?: string } = TICKET;
let refusal: { code: string; field: string[] | null; message: string } | null = null;

beforeEach(() => {
  customers.limit = 'every';
  ticketAnswer = TICKET;
  refusal = null;
  seen.hook = null;
  toast.mockReset();
  post.mockReset();
  post.mockImplementation(async (_url: string, body: GraphQlBody) => {
    if (body.query?.includes('query GetTicket')) return { ok: true, data: { data: { ticket: ticketAnswer } } };
    if (body.query?.includes('ticketStatuses')) return { ok: true, data: { data: { ticketStatuses: [] } } };
    const payload = { ticket: TICKET, userErrors: [] };
    const updated = refusal ? { ticket: null, userErrors: [refusal] } : payload;
    const answers = { updateTicket: updated, unlinkOrganizationFromTicket: payload, unlinkDeviceFromTicket: payload };
    const others = { assignTicket: payload, unassignTicket: payload, unlinkRequesterFromTicket: payload };
    return { ok: true, data: { data: { ...answers, ...others } } };
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
});

describe('useCreateTicketForm save', () => {
  it('saves an edit of a ticket whose description is over 5,000 characters, the description whole', async () => {
    await open('t1');
    act(() => current().form.setValue('title', 'New title'));
    await save();
    expect(inputsOf('updateTicket')).toEqual([
      expect.objectContaining({ id: 't1', title: 'New title', description: TICKET.description }),
    ]);
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Cannot save yet' }));
  });

  it('says why an edit cannot be saved', async () => {
    await open('t1');
    act(() => current().form.setValue('title', ''));
    await save();
    expect(inputsOf('updateTicket')).toEqual([]);
    expect(toast).toHaveBeenCalledExactlyOnceWith({
      title: 'Cannot save yet',
      description: 'Title is required',
      variant: 'destructive',
    });
  });

  it('keeps the 5,000 characters on a new ticket, and says so', async () => {
    await open(null);
    act(() => {
      current().form.setValue('title', 'New ticket');
      current().form.setValue('description', 'd'.repeat(5_001));
    });
    await save();
    expect(inputsOf('createTicket')).toEqual([]);
    expect(toast).toHaveBeenCalledExactlyOnceWith({
      title: 'Cannot save yet',
      description: 'Description must be at most 5000 characters',
      variant: 'destructive',
    });
  });
});

describe('useCreateTicketForm of a person limited to some customers', () => {
  it('says Save must wait until it is known whether they are', async () => {
    customers.limit = 'loading';
    await open(null);
    expect(current().isLoadingAccess).toBe(true);
    customers.limit = 'limited';
    await open(null);
    expect(current().isLoadingAccess).toBe(false);
  });

  it('asks for a customer also before their own user id is known', async () => {
    customers.limit = 'limited';
    await open(null);
    act(() => current().form.setValue('title', 'New ticket'));
    await save();
    expect(inputsOf('createTicket')).toEqual([]);
    expect(toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ description: 'Select a customer, or assign the ticket to yourself' }),
    );
  });
});

describe('useCreateTicketForm save of the assignee', () => {
  it('sends no assignee it did not change: each assign notifies them again', async () => {
    ticketAnswer = { ...TICKET, assignedTo: 'u-7' };
    await open('t1');
    act(() => current().form.setValue('title', 'New title'));
    await save();

    expect(inputsOf('updateTicket')).toHaveLength(1);
    expect(writes()).not.toContain('assignTicket');
    expect(writes()).not.toContain('unassignTicket');
  });

  it('sends a changed one, and unassigns when it was cleared', async () => {
    ticketAnswer = { ...TICKET, assignedTo: 'u-7' };
    await open('t1');
    act(() => current().form.setValue('assignedTo', 'u-8'));
    await save();
    expect(inputsOf('assignTicket')).toEqual([expect.objectContaining({ assigneeId: 'u-8' })]);

    act(() => current().form.setValue('assignedTo', null));
    await save();
    expect(inputsOf('unassignTicket')).toHaveLength(1);
  });
});

describe('useCreateTicketForm save of the requester', () => {
  it('sends nothing about a requester nobody touched', async () => {
    await open('t1');
    await save();

    expect(inputsOf('updateTicket')[0]).not.toHaveProperty('requesterId');
    expect(writes()).not.toContain('unlinkRequesterFromTicket');
  });

  it('sends a new requester in the same write as a new customer', async () => {
    await open('t1');
    act(() => {
      current().form.setValue('organizationId', 'org-2');
      current().form.setValue('requesterId', 'p-1');
    });
    await save();

    expect(inputsOf('updateTicket')).toEqual([
      expect.objectContaining({ organizationId: 'org-2', requesterId: 'p-1' }),
    ]);
    expect(writes()).not.toContain('unlinkRequesterFromTicket');
  });

  it('clears the requester with a write of its own, after the update', async () => {
    await open('t1');
    act(() => current().form.setValue('requesterId', null));
    await save();

    expect(inputsOf('updateTicket')[0]).not.toHaveProperty('requesterId');
    expect(writes().slice(-2)).toEqual(['updateTicket', 'unlinkRequesterFromTicket']);
    expect(inputsOf('unlinkRequesterFromTicket')).toEqual([{ id: 't1' }]);
  });

  it('leaves the requester when the update is refused', async () => {
    refusal = { code: 'TICKET_INVALID', field: null, message: 'Ticket is locked' };
    await open('t1');
    act(() => current().form.setValue('requesterId', null));
    await save();

    expect(writes()).toContain('updateTicket');
    expect(writes()).not.toContain('unlinkRequesterFromTicket');
    expect(current().form.getFieldState('requesterId').error).toBeUndefined();
  });

  it('says a requester refusal at the field, keeping what was typed, and reads the ticket again', async () => {
    refusal = { code: 'TICKET_REQUESTER_NOT_ELIGIBLE', field: ['requesterId'], message: 'No.' };
    await open('t1');
    act(() => {
      current().form.setValue('title', 'New title');
      current().form.setValue('requesterId', 'p-1');
    });
    const reads = ticketReads();
    await save();

    expect(current().form.getFieldState('requesterId').error?.message).toBe(
      'This person cannot be a requester: they are deprovisioned or marked Not a person.',
    );
    expect(current().form.getValues('title')).toBe('New title');
    expect(ticketReads()).toBeGreaterThan(reads);
  });
});
