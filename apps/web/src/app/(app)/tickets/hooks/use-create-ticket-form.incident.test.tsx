/**
 * A new ticket filed from an incident group (CU-17tkuw6fcge): it is linked to the whole incident
 * (`CreateTicketInput.insightGroupId`) and the incident's devices go with the create as its related devices
 * (`assignedDeviceIds`, 50 at most). A ticket filed from an incident without a group, or from the Tickets page, is
 * created as before.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TicketPrefill } from '@/lib/routes';
import { useCreateTicketForm } from './use-create-ticket-form';

interface Ref {
  id: string;
  label: string;
}

const { post, toast, applyDiff, group } = vi.hoisted(() => ({
  post: vi.fn(),
  toast: vi.fn(),
  applyDiff: vi.fn(async (_input: unknown) => undefined),
  group: {
    asked: [] as (string | undefined)[],
    answer: { devices: null as Ref[] | null, isLoading: false, failed: false },
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
// A new `toast` each render re-runs the seeding effect on every render, so only its ref keeps it to once.
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({
  useToast: () => ({ toast: (...args: unknown[]) => toast(...args) }),
}));

// The barrels drag the pickers (and their Relay `graphql` tags) in: see use-create-ticket-form.prefill.test.tsx.
vi.mock('@/app/components/shared/tags', () => vi.importActual('@/app/components/shared/tags/optimistic-tag-id'));
vi.mock('@/components/assignments', async () => {
  const schema = await vi.importActual('@/components/assignments/schema');
  const targetIds = await vi.importActual('@/components/assignments/assigned-target-ids');
  return {
    ...schema,
    ...targetIds,
    useAssignedItems: () => ({ value: {}, isReady: true, isLoading: false }),
    useApplyAssignmentsDiff: () => ({ mutateAsync: applyDiff }),
  };
});
// The read itself is pinned in use-incident-group-devices.test.tsx; here it answers what each test sets.
vi.mock('./use-incident-group-devices', () => ({
  useIncidentGroupDevices: (groupId: string | undefined) => {
    group.asked.push(groupId);
    return group.answer;
  },
}));
vi.mock('@/lib/api-client', () => ({ apiClient: { post, get: vi.fn(async () => ({ ok: true, data: {} })) } }));

interface GraphQlBody {
  query?: string;
  variables?: { input?: Record<string, unknown> };
}

/** A global `Machine` id, the form the device picker and the incident's devices give a row. */
const machineId = (n: number) => btoa(`Machine:m-${n}`);
const device = (n: number): Ref => ({ id: machineId(n), label: `host-${n}` });

const FROM_INCIDENT: TicketPrefill = {
  title: 'Disk space low',
  deviceId: 'm-1',
  deviceName: 'host-1',
  insightId: 'insight-1',
  insightTitle: 'Disk space low',
};
const FROM_GROUP: TicketPrefill = { ...FROM_INCIDENT, insightGroupId: 'group-1' };
/** The incident fields the group page passes for an incident whose findings are all gone: no finding, no device. */
const FROM_GROUP_WITHOUT_FINDINGS: TicketPrefill = {
  title: 'Disk space low',
  insightTitle: 'Disk space low',
  insightGroupId: 'group-1',
};

const seen = { hook: null as ReturnType<typeof useCreateTicketForm> | null };

function Harness({ prefill }: { prefill?: TicketPrefill }) {
  const result = useCreateTicketForm({ ticketId: null, prefill });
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

/** Renders the form, or renders it again with the same state (a new answer from the group read). */
async function render(prefill?: TicketPrefill) {
  act(() => {
    root.render(
      <QueryClientProvider client={client}>
        <Harness prefill={prefill} />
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

const createInputs = () =>
  post.mock.calls
    .map(([, body]) => body as GraphQlBody)
    .filter(body => body.query?.includes('createTicket('))
    .map(body => body.variables?.input);

/** The rows assigned after the create, by kind. */
const assignedAfter = () => applyDiff.mock.calls.map(([call]) => (call as { next: Record<string, Ref[]> }).next);

const deviceRow = () => current().form.getValues('assignments')?.DEVICE;

beforeEach(() => {
  seen.hook = null;
  group.asked = [];
  group.answer = { devices: null, isLoading: false, failed: false };
  toast.mockReset();
  applyDiff.mockClear();
  post.mockReset();
  post.mockImplementation(async (_url: string, body: GraphQlBody) => {
    if (body.query?.includes('createTicket(')) {
      return { ok: true, data: { data: { createTicket: { ticket: { id: 'n1', ticketId: 'n1' }, userErrors: [] } } } };
    }
    return { ok: true, data: { data: {} } };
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

describe('useCreateTicketForm: a ticket filed from an incident group', () => {
  it('lists the incident devices as related devices and sends them, with the group, in the create', async () => {
    group.answer = { devices: [device(1), device(2)], isLoading: false, failed: false };
    await render(FROM_GROUP);

    expect(group.asked.at(-1)).toBe('group-1');
    expect(deviceRow()).toEqual([device(1), device(2)]);

    await save();

    expect(createInputs()).toEqual([
      expect.objectContaining({
        title: 'Disk space low',
        deviceId: 'm-1',
        insightId: 'insight-1',
        insightGroupId: 'group-1',
        assignedDeviceIds: [machineId(1), machineId(2)],
      }),
    ]);
    // Not assigned a second time after the create.
    expect(assignedAfter().map(next => next.DEVICE)).toEqual([[]]);
  });

  it('sends the first 50 devices in the create and assigns the rest after it', async () => {
    const incidentDevices = Array.from({ length: 50 }, (_, index) => device(index + 1));
    group.answer = { devices: incidentDevices, isLoading: false, failed: false };
    await render(FROM_GROUP);
    act(() =>
      current().form.setValue('assignments', {
        ...current().form.getValues('assignments'),
        DEVICE: [...incidentDevices, device(51)],
      }),
    );

    await save();

    expect(createInputs()[0]?.assignedDeviceIds).toEqual(incidentDevices.map(ref => ref.id));
    expect(assignedAfter().map(next => next.DEVICE)).toEqual([[device(51)]]);
  });

  it('puts the incident devices ahead of devices picked before they loaded, each device once', async () => {
    group.answer = { devices: null, isLoading: true, failed: false };
    await render(FROM_GROUP);
    expect(current().isLoadingIncidentDevices).toBe(true);
    act(() =>
      current().form.setValue('assignments', {
        ...current().form.getValues('assignments'),
        DEVICE: [device(9), device(2)],
      }),
    );

    group.answer = { devices: [device(1), device(2)], isLoading: false, failed: false };
    await render(FROM_GROUP);

    expect(current().isLoadingIncidentDevices).toBe(false);
    expect(deviceRow()).toEqual([device(1), device(2), device(9)]);
  });

  it('seeds the devices once: a device the user then removes stays removed', async () => {
    group.answer = { devices: [device(1), device(2)], isLoading: false, failed: false };
    await render(FROM_GROUP);
    act(() =>
      current().form.setValue('assignments', { ...current().form.getValues('assignments'), DEVICE: [device(2)] }),
    );

    group.answer = { devices: [device(1), device(2)], isLoading: false, failed: false };
    await render(FROM_GROUP);

    expect(deviceRow()).toEqual([device(2)]);
  });

  it('links the ticket to neither the incident nor its group once the incident row is removed', async () => {
    group.answer = { devices: [device(1)], isLoading: false, failed: false };
    await render(FROM_GROUP);
    act(() => {
      const { INSIGHT: _dropped, ...rest } = current().form.getValues('assignments') ?? {};
      current().form.setValue('assignments', rest);
    });

    await save();

    const [input] = createInputs();
    expect(input).toMatchObject({ title: 'Disk space low' });
    expect(input).not.toHaveProperty('insightId', expect.anything());
    expect(input).not.toHaveProperty('insightGroupId', expect.anything());
    expect(input).not.toHaveProperty('assignedDeviceIds');
    // The devices it still lists are assigned after the create, as on any ticket.
    expect(assignedAfter().map(next => next.DEVICE)).toEqual([[device(1)]]);
  });

  it.each([
    ['load', { devices: [device(1)], isLoading: false, failed: false }],
    ['fail to load', { devices: null, isLoading: false, failed: true }],
  ])('leaves the devices alone when the incident row is removed before they %s', async (_case, answer) => {
    group.answer = { devices: null, isLoading: true, failed: false };
    await render(FROM_GROUP);
    act(() => {
      const { INSIGHT: _dropped, ...rest } = current().form.getValues('assignments') ?? {};
      current().form.setValue('assignments', rest);
    });

    group.answer = answer;
    await render(FROM_GROUP);

    expect(deviceRow()).toBeUndefined();
    expect(toast).not.toHaveBeenCalled();
  });

  it('stops holding Save for the devices once the incident row is removed', async () => {
    group.answer = { devices: null, isLoading: true, failed: false };
    await render(FROM_GROUP);
    expect(current().isLoadingIncidentDevices).toBe(true);

    act(() => {
      const { INSIGHT: _dropped, ...rest } = current().form.getValues('assignments') ?? {};
      current().form.setValue('assignments', rest);
    });
    await settle();

    expect(current().isLoadingIncidentDevices).toBe(false);
  });

  it('keeps the group it was opened for when the page passes another', async () => {
    group.answer = { devices: [device(1)], isLoading: false, failed: false };
    await render(FROM_GROUP);
    await render({ ...FROM_GROUP, insightGroupId: 'group-2' });

    expect(new Set(group.asked)).toEqual(new Set(['group-1']));

    await save();

    expect(createInputs()[0]).toMatchObject({ insightGroupId: 'group-1' });
  });

  it('says once that the devices could not be loaded, and saves the ticket linked to the group without them', async () => {
    group.answer = { devices: null, isLoading: false, failed: true };
    await render(FROM_GROUP);
    await render(FROM_GROUP);

    expect(toast).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: 'Error', variant: 'destructive' }));
    expect(deviceRow()).toBeUndefined();

    await save();

    const [input] = createInputs();
    expect(input).toMatchObject({ insightId: 'insight-1', insightGroupId: 'group-1' });
    expect(input).not.toHaveProperty('assignedDeviceIds');
  });

  it('links the ticket to an incident whose findings are all gone, which has no incident row to keep', async () => {
    group.answer = { devices: [], isLoading: false, failed: false };
    await render(FROM_GROUP_WITHOUT_FINDINGS);

    expect(group.asked.at(-1)).toBe('group-1');

    await save();

    const [input] = createInputs();
    expect(input).toMatchObject({ title: 'Disk space low', insightGroupId: 'group-1' });
    expect(input).not.toHaveProperty('insightId', expect.anything());
  });

  it('holds Save for, and sends, the devices of a finding that joined such an incident since the page drew', async () => {
    group.answer = { devices: null, isLoading: true, failed: false };
    await render(FROM_GROUP_WITHOUT_FINDINGS);
    expect(current().isLoadingIncidentDevices).toBe(true);

    group.answer = { devices: [device(1)], isLoading: false, failed: false };
    await render(FROM_GROUP_WITHOUT_FINDINGS);

    expect(current().isLoadingIncidentDevices).toBe(false);
    expect(deviceRow()).toEqual([device(1)]);

    await save();

    expect(createInputs()[0]).toMatchObject({ insightGroupId: 'group-1', assignedDeviceIds: [machineId(1)] });
  });
});

describe('useCreateTicketForm: tickets filed from anywhere else are created as before', () => {
  it('an incident without a group asks for no devices and sends neither field', async () => {
    await render(FROM_INCIDENT);
    act(() =>
      current().form.setValue('assignments', { ...current().form.getValues('assignments'), DEVICE: [device(3)] }),
    );

    await save();

    expect(group.asked.every(id => id === undefined)).toBe(true);
    expect(current().isLoadingIncidentDevices).toBe(false);
    const [input] = createInputs();
    expect(input).toMatchObject({ insightId: 'insight-1' });
    expect(input).not.toHaveProperty('insightGroupId', expect.anything());
    expect(input).not.toHaveProperty('assignedDeviceIds');
    expect(assignedAfter().map(next => next.DEVICE)).toEqual([[device(3)]]);
  });

  it('the Tickets page assigns picked devices after the create, as before', async () => {
    await render(undefined);
    act(() => {
      current().form.setValue('title', 'Printer offline');
      current().form.setValue('assignments', { DEVICE: [device(4)] });
    });

    await save();

    expect(group.asked.every(id => id === undefined)).toBe(true);
    const [input] = createInputs();
    expect(input).toMatchObject({ title: 'Printer offline' });
    expect(input).not.toHaveProperty('insightGroupId', expect.anything());
    expect(input).not.toHaveProperty('assignedDeviceIds');
    expect(assignedAfter().map(next => next.DEVICE)).toEqual([[device(4)]]);
  });
});
