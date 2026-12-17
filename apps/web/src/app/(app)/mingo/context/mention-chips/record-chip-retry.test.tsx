/**
 * A record chip whose read failed reads its record again on a later mount, once its wait is over, and shows its
 * title; it does not ask again while it waits, nor after its last try; and a chip that read its record asks nothing
 * on a remount. Run against a real Relay environment, since the bug lives in Relay's query cache: it keeps a failed
 * read and throws it again on every mount with the same `fetchKey`, without a request.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { OPENFRAME_RECORD_KIND } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { type ChatRuntime, ChatRuntimeContext } from '@flamingo-stack/openframe-frontend-core/contexts';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toGlobalId } from '@/lib/relay-id';
import { routes } from '@/lib/routes';
import { RECORD_CHIP_RETRY_DELAYS_MS, resetRecordChipFailures } from './record-chip-failures';

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const load = async (modules: Promise<{ default: unknown }>[]) => (await Promise.all(modules)).map(m => m.default);
  const loaded = await load([
    import('@/__generated__/relayMentionChipsNodeQuery.graphql'),
    import('@/__generated__/relayMentionChipsInsightGroupFindingsQuery.graphql'),
    import('@/__generated__/relayMentionChipsInsightGroupQuery.graphql'),
    import('@/__generated__/relayMentionChipsInsightQuery.graphql'),
  ]);
  const names = [
    'relayMentionChipsNodeQuery',
    'relayMentionChipsInsightGroupFindingsQuery',
    'relayMentionChipsInsightGroupQuery',
    'relayMentionChipsInsightQuery',
  ];
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index]]));
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    // CommonJS: the provider is only on `default`.
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => {
      const name = /query\s+(\w+)/.exec(strings.join(''))?.[1] ?? '';
      return artifacts[name] ?? {};
    },
  };
});

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/dashboard' }));

// The lib `Tag` measures its label for the truncation tooltip; jsdom has no `ResizeObserver`.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

import { GraphqlMentionChip } from './relay-mention-chips';

const MACHINE_ID = 'machine-1';
const FINDING_ID = toGlobalId('Insight', 'finding-1');

/** The backend. An operation named in `failing` fails at the network, as an aborted request does. */
const backend = {
  failing: new Set<string>(),
  requests: [] as string[],
};

function answer(name: string): unknown {
  switch (name) {
    case 'relayMentionChipsNodeQuery':
      return {
        node: {
          __typename: 'Machine',
          id: toGlobalId('Machine', MACHINE_ID),
          hostname: 'desktop-01',
          displayName: 'Reception PC',
          nickname: null,
        },
      };
    case 'relayMentionChipsInsightGroupFindingsQuery':
      return { insights: { edges: [] } };
    case 'relayMentionChipsInsightQuery':
      return { insight: { id: FINDING_ID, title: 'Firewall is off' } };
    default:
      throw new Error(`unexpected operation ${name}`);
  }
}

const runtime = {
  endpoints: {},
  navigation: {
    mode: 'host',
    navigate: () => true,
    openExternal: () => {},
    decideNewTab: () => false,
    opensTabs: false,
  },
  source: 'openframe',
} as unknown as ChatRuntime;

let environment: Environment;

/** A new environment: an empty store and query cache, as after Relay let the record go. */
function freshEnvironment(): Environment {
  return new Environment({
    network: Network.create(async request => {
      backend.requests.push(request.name);
      if (backend.failing.has(request.name)) throw new TypeError('Failed to fetch');
      return { data: answer(request.name) as never };
    }),
    store: new Store(new RecordSource()),
  });
}
let container: HTMLDivElement;
let root: Root;
let now: number;

beforeEach(() => {
  resetRecordChipFailures();
  backend.failing.clear();
  backend.requests.length = 0;
  now = Date.parse('2026-12-16T10:00:00Z');
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  environment = freshEnvironment();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

const settle = async () => {
  await act(async () => {
    await new Promise(done => setTimeout(done, 10));
  });
};

type Kind = typeof OPENFRAME_RECORD_KIND.DEVICE | typeof OPENFRAME_RECORD_KIND.INSIGHT;

/** Mounts the chip afresh (as a chat switch does): the previous one is unmounted first. */
async function mountChip(kind: Kind, id: string, fallbackLabel: string) {
  act(() => root.render(null));
  act(() =>
    root.render(
      <ChatRuntimeContext.Provider value={runtime}>
        <RelayEnvironmentProvider environment={environment}>
          <GraphqlMentionChip kind={kind} id={id} fallbackLabel={fallbackLabel} />
        </RelayEnvironmentProvider>
      </ChatRuntimeContext.Provider>,
    ),
  );
  await settle();
}

const link = () => container.querySelector<HTMLAnchorElement>('a:not([target="_blank"])');
const after = (ms: number) => {
  now += ms;
};

describe('a device chip whose read failed', () => {
  const mount = () => mountChip(OPENFRAME_RECORD_KIND.DEVICE, MACHINE_ID, 'DESKTOP-FALLBACK');

  it('reads again on its next mount after its wait, and shows its name', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    backend.failing.add('relayMentionChipsNodeQuery');
    await mount();
    expect(container.textContent).toContain('DESKTOP-FALLBACK');
    expect(backend.requests).toEqual(['relayMentionChipsNodeQuery']);

    backend.failing.clear();
    after(RECORD_CHIP_RETRY_DELAYS_MS[0]);
    await mount();
    expect(backend.requests).toEqual(['relayMentionChipsNodeQuery', 'relayMentionChipsNodeQuery']);
    expect(container.textContent).toContain('Reception PC');
    expect(link()?.getAttribute('href')).toBe(routes.devices.details(MACHINE_ID));
  });

  it('asks nothing and logs nothing on a mount inside its wait, and leaves its wait as it was', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    backend.failing.add('relayMentionChipsNodeQuery');
    await mount();
    const caught = errors.mock.calls.length;

    // Remounts inside the wait (a chat switch's burst, or the user switching back fast) neither read nor throw.
    after(RECORD_CHIP_RETRY_DELAYS_MS[0] - 1_000);
    await mount();
    await mount();
    expect(backend.requests).toHaveLength(1);
    expect(errors.mock.calls.length).toBe(caught);
    expect(container.textContent).toContain('DESKTOP-FALLBACK');

    // Had those mounts restarted the wait, this one would still wait.
    backend.failing.clear();
    after(1_000);
    await mount();
    expect(backend.requests).toHaveLength(2);
    expect(container.textContent).toContain('Reception PC');
  });

  it('waits longer after each failure, and stops asking after its last try', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    backend.failing.add('relayMentionChipsNodeQuery');
    await mount();
    for (const delay of RECORD_CHIP_RETRY_DELAYS_MS) {
      after(delay - 1);
      await mount();
      const asked = backend.requests.length;
      after(1);
      await mount();
      expect(backend.requests).toHaveLength(asked + 1);
    }
    expect(backend.requests).toHaveLength(RECORD_CHIP_RETRY_DELAYS_MS.length + 1);

    after(24 * 60 * 60_000);
    await mount();
    expect(backend.requests).toHaveLength(RECORD_CHIP_RETRY_DELAYS_MS.length + 1);
    expect(container.textContent).toContain('DESKTOP-FALLBACK');
  });
});

describe('a device chip that read its record after a failure', () => {
  const mount = () => mountChip(OPENFRAME_RECORD_KIND.DEVICE, MACHINE_ID, 'DESKTOP-FALLBACK');
  /** Fails once, recovers after the first wait: the chip shows the device again. */
  const failAndRecover = async () => {
    backend.failing.add('relayMentionChipsNodeQuery');
    await mount();
    backend.failing.clear();
    after(RECORD_CHIP_RETRY_DELAYS_MS[0]);
    await mount();
    expect(container.textContent).toContain('Reception PC');
  };

  it('waits the first wait again after its next failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await failAndRecover();
    expect(backend.requests).toHaveLength(2);

    // A later failure, once Relay has let the record go (a fresh store), so the read goes to the network.
    after(10 * 60_000);
    environment = freshEnvironment();
    backend.failing.add('relayMentionChipsNodeQuery');
    await mount();
    expect(backend.requests).toHaveLength(3);
    expect(container.textContent).toContain('DESKTOP-FALLBACK');

    backend.failing.clear();
    after(RECORD_CHIP_RETRY_DELAYS_MS[0]);
    await mount();
    expect(backend.requests).toHaveLength(4);
    expect(container.textContent).toContain('Reception PC');
  });

  it('never stops trying when its failures are spread between reads that succeed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    for (let round = 0; round < RECORD_CHIP_RETRY_DELAYS_MS.length + 2; round++) {
      environment = freshEnvironment();
      await failAndRecover();
      after(10 * 60_000);
    }
    expect(backend.requests).toHaveLength(2 * (RECORD_CHIP_RETRY_DELAYS_MS.length + 2));
  });

  it('ends the row on a read from the store too, with no request', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await failAndRecover();
    await mount();
    expect(backend.requests).toHaveLength(2);

    environment = freshEnvironment();
    backend.failing.add('relayMentionChipsNodeQuery');
    await mount();
    backend.failing.clear();
    after(RECORD_CHIP_RETRY_DELAYS_MS[0]);
    await mount();
    expect(backend.requests).toHaveLength(4);
    expect(container.textContent).toContain('Reception PC');
  });
});

describe('several chips of one record whose read failed', () => {
  it('count the failure once, and read again after the first wait', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    backend.failing.add('relayMentionChipsNodeQuery');
    const mountMany = async () => {
      act(() => root.render(null));
      act(() =>
        root.render(
          <ChatRuntimeContext.Provider value={runtime}>
            <RelayEnvironmentProvider environment={environment}>
              {[1, 2, 3].map(n => (
                <GraphqlMentionChip
                  key={n}
                  kind={OPENFRAME_RECORD_KIND.DEVICE}
                  id={MACHINE_ID}
                  fallbackLabel="DESKTOP-FALLBACK"
                />
              ))}
            </RelayEnvironmentProvider>
          </ChatRuntimeContext.Provider>,
        ),
      );
      await settle();
    };
    await mountMany();
    expect(backend.requests).toHaveLength(1);

    backend.failing.clear();
    after(RECORD_CHIP_RETRY_DELAYS_MS[0]);
    await mountMany();
    expect(backend.requests).toHaveLength(2);
    expect(container.textContent).toContain('Reception PC');
  });
});

describe('a chip given another record', () => {
  it('reads the new record, whatever the first one is waiting for', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    backend.failing.add('relayMentionChipsNodeQuery');
    await mountChip(OPENFRAME_RECORD_KIND.DEVICE, 'machine-gone', 'GONE');
    // Mounted again inside the wait: it reads nothing.
    await mountChip(OPENFRAME_RECORD_KIND.DEVICE, 'machine-gone', 'GONE');
    expect(backend.requests).toHaveLength(1);

    // That waiting chip, re-rendered (not remounted) with another record.
    backend.failing.clear();
    act(() =>
      root.render(
        <ChatRuntimeContext.Provider value={runtime}>
          <RelayEnvironmentProvider environment={environment}>
            <GraphqlMentionChip kind={OPENFRAME_RECORD_KIND.DEVICE} id={MACHINE_ID} fallbackLabel="DESKTOP-FALLBACK" />
          </RelayEnvironmentProvider>
        </ChatRuntimeContext.Provider>,
      ),
    );
    await settle();
    expect(backend.requests).toHaveLength(2);
    expect(container.textContent).toContain('Reception PC');
  });
});

describe('a device chip that read its record', () => {
  it('asks nothing on a remount', async () => {
    await mountChip(OPENFRAME_RECORD_KIND.DEVICE, MACHINE_ID, 'DESKTOP-FALLBACK');
    await mountChip(OPENFRAME_RECORD_KIND.DEVICE, MACHINE_ID, 'DESKTOP-FALLBACK');
    expect(backend.requests).toEqual(['relayMentionChipsNodeQuery']);
    expect(container.textContent).toContain('Reception PC');
  });
});

describe('an incident chip whose first read failed', () => {
  it('reads its whole chain again after its wait, and opens the finding', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    backend.failing.add('relayMentionChipsInsightGroupFindingsQuery');
    await mountChip(OPENFRAME_RECORD_KIND.INSIGHT, FINDING_ID, 'Firewall alert');
    expect(link()?.getAttribute('href')).toBe(routes.incidents.list);

    backend.failing.clear();
    after(RECORD_CHIP_RETRY_DELAYS_MS[0]);
    await mountChip(OPENFRAME_RECORD_KIND.INSIGHT, FINDING_ID, 'Firewall alert');
    expect(backend.requests).toEqual([
      'relayMentionChipsInsightGroupFindingsQuery',
      'relayMentionChipsInsightGroupFindingsQuery',
      'relayMentionChipsInsightQuery',
    ]);
    expect(container.textContent).toContain('Firewall is off');
    expect(link()?.getAttribute('href')).toBe(routes.incidents.details(FINDING_ID));
  });
});

describe('an incident chip whose finding is gone', () => {
  it('does not count its group read as a read of the record, and stops after its last try', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // The group's findings list answers (empty), the finding itself fails every time.
    backend.failing.add('relayMentionChipsInsightQuery');
    const mount = () => mountChip(OPENFRAME_RECORD_KIND.INSIGHT, FINDING_ID, 'Firewall alert');
    await mount();
    for (const delay of RECORD_CHIP_RETRY_DELAYS_MS) {
      after(delay);
      await mount();
    }
    const asked = backend.requests.filter(name => name === 'relayMentionChipsInsightQuery').length;
    expect(asked).toBe(RECORD_CHIP_RETRY_DELAYS_MS.length + 1);

    after(24 * 60 * 60_000);
    await mount();
    expect(backend.requests.filter(name => name === 'relayMentionChipsInsightQuery')).toHaveLength(asked);
    expect(link()?.getAttribute('href')).toBe(routes.incidents.list);
  });
});

describe('the chip source', () => {
  it('passes the fetchKey to every read, or a failed one is never asked again', () => {
    const source = readFileSync(resolve(import.meta.dirname, 'relay-mention-chips.tsx'), 'utf8');
    expect(source.match(/useLazyLoadQuery</g)).toHaveLength(6);
    expect(source.match(/\{ fetchPolicy: 'store-or-network', fetchKey \}/g)).toHaveLength(6);
  });
});
