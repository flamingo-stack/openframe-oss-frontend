/**
 * The customer page's tabs while the flags are read. A tab that is on in every SaaS environment (Users, Groups, Device
 * Guardrails) keeps its place; one that is not (Memory, Incident Settings) is kept only for a link to it, so the strip
 * never draws a tab that then goes. The open tab sits in a loading scope, where it reads nothing, until its flags
 * (the tab's own and the tables') are answered.
 */

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { INCIDENT_GROUPS_FLAG } from '@/lib/feature-flags';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const url = vi.hoisted(() => ({ search: '' }));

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
    organization: { id: 'org-1', organizationId: 'org-1', name: 'Northwind', status: 'ACTIVE' },
    isLoading: false,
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
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  stubLayoutApis();
  window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'saas-tenant' };
  useFeatureFlagsStore.getState().reset();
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
  return [...container.querySelectorAll('button')].map(b => b.textContent?.trim() ?? '').filter(l => labels.has(l));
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
