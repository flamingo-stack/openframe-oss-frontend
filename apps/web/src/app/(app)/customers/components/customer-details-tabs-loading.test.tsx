/**
 * The customer page's tabs while the flags are read. A tab that is on in every SaaS environment (Users, Groups, Device
 * Guardrails) keeps its place; one that is not (Memory, Incident Settings) is kept only for a link to it, so the strip
 * never draws a tab that then goes. The open tab sits in a loading scope, where it reads nothing, until its flags
 * (the tab's own and the tables') are answered. A tab over another area's data (RBAC, CU-17tkuw6b73x) is there only for
 * a person with that area's View.
 */

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import type { Permission } from '@/lib/access';
import { BETA_BADGE } from '@/lib/beta-badge';
import { INCIDENT_GROUPS_FLAG } from '@/lib/feature-flags';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const url = vi.hoisted(() => ({ search: '' }));
const customer = vi.hoisted(() => ({ loading: false }));

// The real permission gates (RBAC, CU-17tkuw6b73x) over a person whose `/me` the test sets.
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => '/customers/details',
  useSearchParams: () => new URLSearchParams(url.search),
}));
// The tabs' modules carry Relay tags, which need the Babel transform vitest does not run.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>()),
  graphql: () => ({}),
}));
vi.mock('@/app/(app)/mingo/context/use-track-open-view', () => ({ useTrackOpenView: () => undefined }));
vi.mock('../hooks/use-customer-details', () => ({
  customerDetailsQueryKeys: { detail: (id: string) => ['organization-detail', id] },
  useCustomerDetails: () => ({
    organization: customer.loading
      ? null
      : { id: 'org-1', organizationId: 'org-1', name: 'Northwind', status: 'ACTIVE' },
    isLoading: customer.loading,
    error: null,
  }),
}));
vi.mock('../hooks/use-customer-archive', () => ({ useCustomerArchive: () => ({}) }));
// Which tabs there are is the real module's; what one draws is a stand-in that says whether it is in a loading scope.
vi.mock('./details-tabs/customer-tabs', async importOriginal => ({
  ...(await importOriginal<object>()),
  getCustomerTabComponent: (id: string) =>
    function OpenTab() {
      return <output>{useLoadingScope() ? `${id}, loading` : id}</output>;
    },
}));

import { CustomerDetailsView } from './customer-details-view';
import { getCustomerTabs } from './details-tabs/customer-tabs';

const ALL_TABS = getCustomerTabs({
  showDirectory: true,
  showCustomAiAssistant: true,
  showGuardrails: true,
  showDeviceGuardrails: true,
  showMemory: true,
  showIncidentSettings: true,
  access: () => 'allowed',
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  stubLayoutApis();
  window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'saas-tenant' };
  useFeatureFlagsStore.getState().reset();
  customer.loading = false;
  person.me = everythingBut();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.__ENV = { NODE_ENV: 'test' };
});

function open(tab?: string) {
  url.search = new URLSearchParams({ id: 'org-1', ...(tab && { tab }) }).toString();
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <CustomerDetailsView id="org-1" />
      </QueryClientProvider>,
    ),
  );
}

/** The tab strip's labels, in order (the page's other buttons are its Back and its actions). */
const strip = () => {
  const labels = new Set(ALL_TABS.map(tab => tab.label));
  return [...container.querySelectorAll('button')]
    .map(b => (b.textContent?.trim() ?? '').replace(new RegExp(`${BETA_BADGE}$`), ''))
    .filter(l => labels.has(l));
};
const openTab = () => container.querySelector('output')?.textContent;
/** The server's answer: these flags on, every other one off. */
const answer = (...on: string[]) =>
  act(() =>
    useFeatureFlagsStore
      .getState()
      .setFlags(
        on.map(name => ({ name, enabled: true })) as Parameters<
          ReturnType<typeof useFeatureFlagsStore.getState>['setFlags']
        >[0],
      ),
  );

const EVERY_SAAS_ENVIRONMENT = ['tenant-management', 'tenant-management-v2', 'remote-access-approval'];

it('stamps the Memory and Incident Settings tabs Beta, and no other', () => {
  expect(ALL_TABS.filter(tab => tab.badge).map(tab => [tab.label, tab.badge])).toEqual([
    ['Memory', BETA_BADGE],
    ['Incident Settings', BETA_BADGE],
  ]);
});

describe("a customer's tabs while the flags are read", () => {
  it('draws the strip the answer keeps', () => {
    open();
    const whileLoading = strip();
    expect(whileLoading).toEqual(expect.arrayContaining(['Users', 'Groups']));
    expect(whileLoading).not.toContain('Memory');
    expect(whileLoading).not.toContain('Incident Settings');
    expect(openTab()).toBe('devices, loading');

    answer(...EVERY_SAAS_ENVIRONMENT);
    expect(strip()).toEqual(whileLoading);
    expect(openTab()).toBe('devices');
  });

  it.each([
    { tab: 'users', flags: EVERY_SAAS_ENVIRONMENT },
    { tab: 'customer-device-guardrails', flags: EVERY_SAAS_ENVIRONMENT },
    // Either half opens it: the lock screen message alone, without the remote access permission.
    { tab: 'customer-device-guardrails', flags: ['windows-mdm'] },
    { tab: 'memory', flags: ['ai-mingo-conversation-memory-management'] },
    { tab: 'incident-settings', flags: ['insights', INCIDENT_GROUPS_FLAG] },
  ])('opens a link to $tab on that tab, loading, then live', ({ tab, flags }) => {
    open(tab);
    expect(openTab()).toBe(`${tab}, loading`);
    answer(...flags);
    expect(openTab()).toBe(tab);
  });

  it('drops Device Guardrails when neither of its flags is on', () => {
    open('customer-device-guardrails');
    answer('tenant-management', 'tenant-management-v2');
    expect(openTab()).toBe('devices');
    expect(strip()).not.toContain('Customer Device Guardrails');
  });

  it.each(['memory', 'incident-settings'])('falls back to Devices for a link to %s where it is off', tab => {
    open(tab);
    answer(...EVERY_SAAS_ENVIRONMENT);
    expect(openTab()).toBe('devices');
    expect(strip()).not.toContain(ALL_TABS.find(({ id }) => id === tab)?.label);
  });
});

describe("a customer's tabs while the customer is read", () => {
  // Whether it is archived is not known yet, and the API refuses an archived one's lists (CU-17tkuw6h6c2).
  it.each(['users', 'user-groups'])('holds %s in its loading form, where it reads nothing', tab => {
    customer.loading = true;
    answer(...EVERY_SAAS_ENVIRONMENT);
    open(tab);
    expect(openTab()).toBe(`${tab}, loading`);
    customer.loading = false;
    open(tab);
    expect(openTab()).toBe(tab);
  });
});

describe("a customer's tabs by permission", () => {
  const EVERY_FLAG = [
    'roles',
    ...EVERY_SAAS_ENVIRONMENT,
    'ai-mingo-conversation-memory-management',
    'insights',
    INCIDENT_GROUPS_FLAG,
  ];
  const openAs = (me: TestPerson['me'], tab?: string, flags = EVERY_FLAG) => {
    person.me = me;
    answer(...flags);
    open(tab);
  };

  it.each<[Permission, string[]]>([
    ['DEVICES_VIEW', ['Devices']],
    ['CLOUD_TENANTS_VIEW', ['Groups']],
    ['TICKETS_VIEW', ['Tickets']],
    ['TIME_ENTRIES_VIEW', ['Worktime']],
    ['SETTINGS_VIEW', ['Customer AI Configuration', 'Customer AI Guardrails']],
    ['REMOTE_SESSIONS_VIEW', ['Customer Device Guardrails']],
    ['MINGO_VIEW', ['Memory']],
    ['INCIDENTS_VIEW', ['Incident Settings']],
    ['KNOWLEDGE_BASE_VIEW', ['Assigned Articles']],
    ['AUDIT_LOG_VIEW', []],
  ])('without %s leaves out %j, and nothing else', (view, gone) => {
    openAs(everythingBut());
    const whole = strip();
    expect(whole).toHaveLength(ALL_TABS.length);
    openAs(everythingBut(view));
    expect(whole.filter(label => !strip().includes(label))).toEqual(gone);
  });

  it('keeps Device Guardrails without View on Remote sessions where it also holds the lock screen message', () => {
    const tab = 'customer-device-guardrails';
    openAs(everythingBut('REMOTE_SESSIONS_VIEW'), tab, [...EVERY_FLAG, 'windows-mdm']);
    expect(openTab()).toBe(tab);
  });

  it('opens the first tab there is, not Devices, for a person without View on Devices', () => {
    openAs(everythingBut('DEVICES_VIEW'));
    expect(openTab()).toBe('users');
    openAs({ permissions: ['CUSTOMERS_VIEW'] });
    expect(strip()).toEqual(['Users', 'Logs', 'Details']);
  });

  it('opens a link to a left out tab on the first one', () => {
    openAs(everythingBut('TICKETS_VIEW'), 'tickets');
    expect(openTab()).toBe('devices');
  });

  it('keeps the strip and draws the open tab loading while /me is read', () => {
    openAs(null, 'tickets');
    // Incident Settings waits, as it does for its flags: most people of most tenants do not have it.
    expect(strip()).toEqual(ALL_TABS.map(tab => tab.label).filter(label => label !== 'Incident Settings'));
    expect(openTab()).toBe('tickets, loading');
  });

  it('draws no panel for a person it may not be for while the roles flag is out', () => {
    person.me = everythingBut('TICKETS_VIEW');
    open('tickets');
    expect(strip()).toContain('Tickets');
    expect(openTab()).toBeUndefined();
  });
});
