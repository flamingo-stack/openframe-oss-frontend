/**
 * The devices of the incident group a new ticket is filed from (CU-17tkuw6fcge): read through Relay from the group's
 * findings, one row per device, at most the 50 `CreateTicketInput.assignedDeviceIds` takes.
 */

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, Observable, RecordSource, Store, type Variables } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_TICKET_DEVICES } from '../constants';
import { useIncidentGroupDevices } from './use-incident-group-devices';

// Vitest runs no Relay Babel transform, so the tag resolves to its compiled artifact, as the transform makes it.
vi.mock('react-relay', async importOriginal => {
  const artifact = (await import('@/__generated__/useIncidentGroupDevicesQuery.graphql')).default;
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return { ...actual.default, ...actual, graphql: () => artifact };
});

interface MachineData {
  id: string;
  nickname: string | null;
  displayName: string | null;
  hostname: string | null;
}

const machine = (n: number, names: Partial<MachineData> = {}): MachineData => ({
  id: `machine-${n}`,
  nickname: null,
  displayName: null,
  hostname: `host-${n}`,
  ...names,
});

const answerWith = (machines: (MachineData | null)[]) => ({
  data: {
    insights: {
      edges: machines.map((m, index) => ({ node: { id: `insight-${index}`, machine: m } })),
    },
  },
});

type Answer = (MachineData | null)[] | 'error';

const requests: { text: string | null | undefined; variables: Variables }[] = [];

function environmentAnswering(answerNow: Answer | (() => Answer)) {
  const network = Network.create((operation, variables) =>
    Observable.create(sink => {
      requests.push({ text: operation.text, variables });
      const answer = typeof answerNow === 'function' ? answerNow() : answerNow;
      if (answer === 'error') sink.error(new Error('boom'));
      else {
        sink.next(answerWith(answer) as never);
        sink.complete();
      }
    }),
  );
  return new Environment({ network, store: new Store(new RecordSource()) });
}

const seen = { value: null as ReturnType<typeof useIncidentGroupDevices> | null };

function Harness({ groupId }: { groupId: string | undefined }) {
  const value = useIncidentGroupDevices(groupId);
  useEffect(() => {
    seen.value = value;
  });
  return null;
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  requests.length = 0;
  seen.value = null;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function open(groupId: string | undefined, answer: Answer | Environment) {
  const environment = answer instanceof Environment ? answer : environmentAnswering(answer);
  await act(async () => {
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <Harness groupId={groupId} />
      </RelayEnvironmentProvider>,
    );
  });
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  if (!seen.value) throw new Error('Harness has not rendered');
  return seen.value;
}

describe('useIncidentGroupDevices', () => {
  it("reads the group's findings oldest first, one row per device, named as the device picker names them", async () => {
    const result = await open('group-1', [
      machine(1, { nickname: 'Front desk', displayName: 'FD-01' }),
      machine(2, { displayName: 'Laptop 2' }),
      null,
      machine(3),
    ]);

    expect(requests.map(request => request.variables)).toEqual([{ groupId: 'group-1', first: 100, list: true }]);
    expect(requests[0]?.text).toContain(
      'insights(filter: {insightGroupIds: [$groupId]}, sort: {field: DETECTED_AT, direction: ASC}, first: $first)',
    );
    expect(result).toEqual({
      devices: [
        { id: machine(1).id, label: 'Front desk' },
        { id: machine(2).id, label: 'Laptop 2' },
        { id: machine(3).id, label: 'host-3' },
      ],
      isLoading: false,
      failed: false,
    });
  });

  it('keeps the first 50 devices of a bigger incident', async () => {
    const machines = Array.from({ length: 60 }, (_, index) => machine(index));
    const { devices } = await open('group-1', machines);

    expect(MAX_TICKET_DEVICES).toBe(50);
    expect(devices?.map(ref => ref.id)).toEqual(machines.slice(0, 50).map(m => m.id));
  });

  it('asks the server again on the next visit, as the incident may have gained devices', async () => {
    let machines = [machine(1)];
    const environment = environmentAnswering(() => machines);
    await open('group-1', environment);
    act(() => root.render(null));

    machines = [machine(1), machine(2)];
    const { devices } = await open('group-1', environment);
    expect(requests).toHaveLength(2);
    expect(devices?.map(ref => ref.id)).toEqual([machine(1).id, machine(2).id]);
  });

  it('asks for nothing without a group', async () => {
    const result = await open(undefined, [machine(1)]);

    expect(requests).toEqual([]);
    expect(result).toEqual({ devices: null, isLoading: false, failed: false });
  });

  it('reports a failed read', async () => {
    const result = await open('group-1', 'error');

    expect(result).toEqual({ devices: null, isLoading: false, failed: true });
  });
});
