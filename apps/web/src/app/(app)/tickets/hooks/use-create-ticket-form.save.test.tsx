/**
 * What Save does with a form that breaks its limits: create keeps the API's 5,000 characters for a description, edit
 * has none (an email ticket's description can be longer), and a form that cannot be saved says why.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  MAX_TICKET_DEVICES: 50,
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

/** The inputs posted to one ticket mutation. */
const inputsOf = (mutation: 'createTicket' | 'updateTicket') =>
  post.mock.calls
    .map(([, body]) => body as GraphQlBody)
    .filter(body => body.query?.includes(`${mutation}(`))
    .map(body => body.variables?.input);

beforeEach(() => {
  seen.hook = null;
  toast.mockReset();
  post.mockReset();
  post.mockImplementation(async (_url: string, body: GraphQlBody) => {
    if (body.query?.includes('query GetTicket')) return { ok: true, data: { data: { ticket: TICKET } } };
    if (body.query?.includes('ticketStatuses')) return { ok: true, data: { data: { ticketStatuses: [] } } };
    const payload = { ticket: TICKET, userErrors: [] };
    const answers = { updateTicket: payload, unlinkOrganizationFromTicket: payload, unlinkDeviceFromTicket: payload };
    return { ok: true, data: { data: { ...answers, unassignTicket: payload } } };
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
