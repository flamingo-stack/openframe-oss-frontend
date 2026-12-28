/** The names of the devices a link picks, over a real Relay store: one request for all of them, named as the app names a device. */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, type GraphQLResponse, Network, RecordSource, Store, type Variables } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeGlobalId, toGlobalId } from '@/lib/relay-id';
import { usePickedDevices } from './use-picked-devices';

// Vitest runs no Relay Babel transform: the tag resolves to its compiled artifact.
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});

const FLEET: Record<string, object> = {
  'm-1': { nickname: "Ann's laptop", displayName: 'LAPTOP-1', hostname: 'laptop-1' },
  'm-2': { nickname: null, displayName: null, hostname: 'server-2' },
};

let requests: Variables[];
let release: (() => void)[];
let failing: boolean;
let environment: Environment;
let container: HTMLDivElement;
let root: Root;
/** What the hook answered, render by render. */
const drawn = vi.fn<(answer: ReturnType<typeof usePickedDevices>) => void>();
const seen = () => {
  const last = drawn.mock.lastCall;
  if (!last) throw new Error('nothing drawn yet');
  return last[0];
};

function Reader({ ids }: { ids: readonly string[] }) {
  drawn(usePickedDevices(ids));
  return null;
}

const answer = (variables: Variables): GraphQLResponse => ({
  data: {
    nodes: (variables.ids as string[]).map(id => {
      const machineId = decodeGlobalId(id)?.rawId ?? '';
      const device = FLEET[machineId];
      return device ? { __typename: 'Machine', id, machineId, ...device } : null;
    }),
  },
});

const show = (ids: readonly string[]) =>
  act(async () =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <Reader ids={ids} />
      </RelayEnvironmentProvider>,
    ),
  );
const settle = () =>
  act(async () => {
    for (const land of release.splice(0)) land();
    await new Promise(resolve => setTimeout(resolve, 0));
  });
const names = () => seen().options.map(({ value, label }) => [value, label]);

beforeEach(() => {
  requests = [];
  release = [];
  failing = false;
  environment = new Environment({
    network: Network.create((_request, variables) => {
      requests.push(variables);
      return new Promise((resolve, reject) => {
        release.push(() => (failing ? reject(new Error('down')) : resolve(answer(variables))));
      });
    }),
    store: new Store(new RecordSource()),
  });
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

describe('usePickedDevices', () => {
  it('asks for nothing when nothing is picked', async () => {
    await show([]);
    expect(requests).toEqual([]);
    expect(seen()).toEqual({ options: [], isLoading: false });
  });

  it('reads every picked device in one request: the nickname, else the hostname', async () => {
    await show(['m-2', 'm-1', 'm-2']);
    expect(seen().isLoading).toBe(true);
    expect(requests).toEqual([{ ids: [toGlobalId('Machine', 'm-1'), toGlobalId('Machine', 'm-2')], list: true }]);

    await settle();
    expect(seen().isLoading).toBe(false);
    expect(names()).toEqual([
      ['m-1', "Ann's laptop"],
      ['m-2', 'server-2'],
    ]);
  });

  it('leaves out a device that does not exist', async () => {
    await show(['m-1', 'm-gone']);
    await settle();
    expect(seen().isLoading).toBe(false);
    expect(names()).toEqual([['m-1', "Ann's laptop"]]);
  });

  it('keeps the names it has while one more device is read, and ends the wait on a failure', async () => {
    await show(['m-1']);
    await settle();
    failing = true;
    await show(['m-1', 'm-2']);
    expect(seen().isLoading).toBe(true);
    expect(names()).toEqual([['m-1', "Ann's laptop"]]);

    await settle();
    expect(seen().isLoading).toBe(false);
    expect(names()).toEqual([['m-1', "Ann's laptop"]]);
  });
});
