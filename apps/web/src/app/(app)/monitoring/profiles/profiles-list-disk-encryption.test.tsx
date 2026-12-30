/**
 * The built-in Disk encryption profile in the Configuration Profiles list while Windows MDM is on (`windows-mdm`): it
 * is not one of the connection's profiles, so it is read apart and heads the first page when the list's search and
 * filters let it through, counted in the total. With the flag off nothing is asked and the list is as before.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerTableFlag, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import type { FeatureFlagGate } from '@/lib/feature-flags';

// RBAC (CU-17tkuw6b73x): roles off, every action's requirement met, as before.
vi.mock('@/app/hooks/use-permission-gate', async importOriginal => ({
  ...(await importOriginal<object>()),
  usePermissionRequirement: () => ({ met: true, reason: '' }),
}));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(),
);
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
const gate = vi.hoisted(() => ({ current: 'on' as FeatureFlagGate }));
const auto = vi.hoisted(() => ({ tick: null as (() => Promise<unknown>) | null }));

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
vi.mock('@/app/(app)/devices/mdm/hooks/use-windows-mdm-gate', () => ({ useWindowsMdmGate: () => gate.current }));
// The auto-refresh's tick, called by hand: its timer waits for the subscription's answer, and no guard is mounted.
vi.mock('@/app/hooks/use-auto-refresh', async importOriginal => {
  const actual = await importOriginal<{ useAutoRefresh: (options: { refetch?: () => Promise<unknown> }) => unknown }>();
  return {
    ...actual,
    useAutoRefresh: (options: { refetch?: () => Promise<unknown> }) => {
      if (options.refetch) auto.tick = options.refetch;
      return actual.useAutoRefresh(options);
    },
  };
});

vi.mock('react-relay', async importOriginal => {
  const names = [
    'profilesTableQuery',
    'profileRow_profile',
    'useProfileCustomersQuery',
    'useDiskEncryptionListRowQuery',
    'diskEncryptionSummary_counts',
  ];
  const loaded = await Promise.all([
    import('@/__generated__/profilesTableQuery.graphql'),
    import('@/__generated__/profileRow_profile.graphql'),
    import('@/__generated__/useProfileCustomersQuery.graphql'),
    import('@/__generated__/useDiskEncryptionListRowQuery.graphql'),
    import('@/__generated__/diskEncryptionSummary_counts.graphql'),
  ]);
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index].default]));
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => {
      const name = /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '';
      return artifacts[name] ?? {};
    },
  };
});

import { WindowsProfiles } from './profiles-list';

const profile = (index: number) => ({
  id: `profile-${index}`,
  name: `Clipboard ${index}`,
  organizationIds: ['org-a'],
  verified: 1,
  verifying: 0,
  pending: 0,
  failed: 0,
  createdAt: '2026-12-08T10:00:00Z',
  incidentRule: { createIncident: true, severity: 'MEDIUM' },
});

const CONNECTION = {
  edges: [{ node: profile(1) }, { node: profile(2) }],
  pageInfo: { startCursor: 'c-start', endCursor: 'c-end', hasNextPage: false, hasPreviousPage: false },
  filteredCount: 2,
  organizationIds: ['org-a'],
};

const SUMMARY = {
  organizationIds: ['org-n', 'org-h'],
  encrypted: 3,
  encrypting: 0,
  verifying: 0,
  pending: 0,
  failed: 1,
};

let summary: typeof SUMMARY;
/** Answers of the built-in row's read still to fail. */
let failingSummaries: number;
let connection: typeof CONNECTION;
let requests: { name: string; variables: Record<string, unknown> }[];
let container: HTMLDivElement;
let root: Root;

const settle = async (ms = 10) => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, ms));
  });
};

async function render() {
  const environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, variables });
      if (request.name === 'profilesTableQuery') return { data: { mdmProfilesConnection: connection } };
      if (request.name === 'useDiskEncryptionListRowQuery') {
        if (failingSummaries > 0) {
          failingSummaries -= 1;
          throw new Error('Fleet is unreachable');
        }
        return { data: { windowsDiskEncryption: summary } };
      }
      return {
        data: {
          nodes: ['org-a', 'org-n', 'org-h'].map(id => ({
            __typename: 'Organization',
            id: `global-${id}`,
            organizationId: id,
            name: id,
            image: null,
          })),
        },
      };
    }),
    store: new Store(new RecordSource()),
  });
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <WindowsProfiles />
      </RelayEnvironmentProvider>,
    ),
  );
  await settle();
}

const openAt = (search: string) => window.history.replaceState(null, '', `/monitoring?tab=profiles${search}`);
const text = () => container.textContent ?? '';
const builtInLink = () => container.querySelector('a[href="/monitoring/profiles/disk-encryption"]');

beforeEach(() => {
  vi.clearAllMocks();
  stubLayoutApis();
  answerTableFlag('off');
  gate.current = 'on';
  connection = CONNECTION;
  summary = SUMMARY;
  failingSummaries = 0;
  requests = [];
  auto.tick = null;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  answerTableFlag('loading');
});

describe('Disk encryption in the Configuration Profiles list', () => {
  it('heads the first page as a built-in profile and is counted', async () => {
    openAt('');
    await render();

    expect(text().indexOf('Disk encryption')).toBeLessThan(text().indexOf('Clipboard 1'));
    expect(text()).toContain('Built in');
    expect(text()).toContain('2 customers');
    expect(text()).toContain('High');
    expect(text()).toContain('1 Failed');
    expect(text()).toContain('3/4 verified');
    expect(text()).toContain('1–3 of 3');
    expect(builtInLink()).toBeTruthy();
  });

  it('is left out when the search or a filter does not let it through', async () => {
    openAt('&search=clip');
    await render();
    expect(text()).not.toContain('Disk encryption');
    expect(text()).toContain('1–2 of 2');

    act(() => root.unmount());
    root = createRoot(container);
    openAt('&profilesStatuses=PENDING');
    await render();
    expect(text()).not.toContain('Disk encryption');
  });

  it('stays on the first page', async () => {
    connection = { ...CONNECTION, pageInfo: { ...CONNECTION.pageInfo, hasPreviousPage: true } };
    openAt('&profileConnectionCursor=c-start');
    await render();

    expect(text()).toContain('Clipboard 1');
    expect(text()).not.toContain('Disk encryption');
  });

  it('is read again with the list on the auto-refresh tick', async () => {
    openAt('');
    await render();
    expect(text()).toContain('1 Failed');

    summary = { ...SUMMARY, failed: 2, encrypted: 2 };
    await act(async () => {
      await auto.tick?.();
    });

    expect(requests.filter(request => request.name === 'useDiskEncryptionListRowQuery')).toHaveLength(2);
    expect(requests.filter(request => request.name === 'profilesTableQuery').length).toBeGreaterThan(1);
    expect(text()).toContain('2 Failed');
  });

  it('shows up on the tick after its first read failed', async () => {
    failingSummaries = 1;
    openAt('');
    await render();
    expect(builtInLink()).toBeNull();
    expect(text()).toContain('Clipboard 1');

    await act(async () => {
      await auto.tick?.();
    });

    expect(builtInLink()).toBeTruthy();
    expect(text()).toContain('1–3 of 3');
  });

  it('asks nothing with Windows MDM off', async () => {
    gate.current = 'off';
    openAt('');
    await render();

    expect(requests.map(request => request.name)).not.toContain('useDiskEncryptionListRowQuery');
    expect(text()).not.toContain('Disk encryption');
    expect(text()).toContain('1–2 of 2');
  });
});
