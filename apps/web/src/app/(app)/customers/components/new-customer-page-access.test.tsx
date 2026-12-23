/**
 * RBAC (CU-17tkuw6b73x): Edit Customer needs Manage on Customers; its AI blocks are read under Settings and the remote
 * access permission under Remote sessions. Without those Views their tabs are left out and their blocks are not mounted,
 * so "Save Customer" saves the details alone. The lock screen message needs no View beyond the page's, so where Windows
 * MDM is on the device guardrails stay.
 */
import type { ActionRequirement, TabItem } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import type { Permission } from '@/lib/access';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

// The real permission gates over a person whose `/me` the test sets.
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
const url = vi.hoisted(() => ({ search: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => '/customers/edit',
  useSearchParams: () => new URLSearchParams(url.search),
}));
vi.mock('@/app/(app)/devices/hooks/use-remote-access-approval-gate', () => ({
  useRemoteAccessApprovalGate: () => 'on',
}));
vi.mock('../hooks/use-customer-form', () => ({
  useCustomerForm: () => ({ form: {}, isEditMode: true, customerLoaded: true, isSubmitting: false, refs: {} }),
}));
vi.mock('../hooks/use-customer-logo', () => ({ useCustomerLogo: () => ({}) }));
vi.mock('./customer-form-fields', () => ({ CustomerFormFields: () => <output>details</output> }));
vi.mock('./customer-ai-configuration/customer-ai-configuration', () => ({
  CustomerAiConfiguration: () => <output>ai configuration</output>,
}));
vi.mock('./customer-guardrails-settings', () => ({
  CustomerGuardrailsSettings: () => <output>ai guardrails</output>,
}));
vi.mock('./customer-device-guardrails-settings', () => ({
  CustomerDeviceGuardrailsSettings: ({ requires }: { requires?: ActionRequirement }) => (
    <output data-requires={requires?.met}>device guardrails</output>
  ),
}));
// The strip's own drawing is the library's; what matters is the tabs it is handed and the one that is open.
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<object>()),
  TabNavigation: (props: { tabs: TabItem[]; activeTab: string; children: (id: string) => React.ReactNode }) => (
    <div data-tabs={props.tabs.map(tab => tab.id).join(' ')} data-open={props.activeTab}>
      {props.children(props.activeTab)}
    </div>
  ),
}));

import { NewCustomerPage } from './new-customer-page';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  person.me = everythingBut();
  useFeatureFlagsStore.setState({ flags: { roles: true }, isLoaded: true });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.getState().reset();
  window.__ENV = { NODE_ENV: 'test' };
});

function editAs(me: TestPerson['me'], tab = 'details') {
  window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'saas-tenant' };
  url.search = `id=org-1&tab=${tab}`;
  person.me = me;
  act(() => root.render(<NewCustomerPage organizationId="org-1" />));
  const strip = container.querySelector<HTMLElement>('[data-tabs]');
  return {
    tabs: strip?.dataset.tabs?.split(' '),
    open: strip?.dataset.open,
    blocks: [...container.querySelectorAll('output')].map(o => o.textContent),
  };
}

describe("Edit Customer's blocks by permission", () => {
  it('has all three for a person with both Views', () => {
    expect(editAs(everythingBut())).toEqual({
      tabs: ['details', 'ai-configuration', 'guardrails', 'device-guardrails'],
      open: 'details',
      blocks: ['details', 'ai configuration', 'ai guardrails', 'device guardrails'],
    });
  });

  it.each<[Permission, string, string[], string[]]>([
    ['SETTINGS_VIEW', 'guardrails', ['details', 'device-guardrails'], ['details', 'device guardrails']],
    [
      'REMOTE_SESSIONS_VIEW',
      'device-guardrails',
      ['details', 'ai-configuration', 'guardrails'],
      ['details', 'ai configuration', 'ai guardrails'],
    ],
  ])('without %s a link to %s opens Details, with %j', (view, tab, tabs, blocks) => {
    expect(editAs(everythingBut(view), tab)).toEqual({ tabs, open: 'details', blocks });
  });

  it.each<[Permission, string]>([
    ['SETTINGS_MANAGE', 'false'],
    ['CUSTOMERS_MANAGE', 'true'],
  ])('without %s the device guardrails are given a requirement that is met: %s', (denied, met) => {
    editAs(everythingBut(denied));
    expect(container.querySelector<HTMLElement>('[data-requires]')?.dataset.requires).toBe(met);
  });

  it('is the plain form with neither', () => {
    expect(editAs(everythingBut('SETTINGS_VIEW', 'REMOTE_SESSIONS_VIEW'))).toEqual({
      tabs: undefined,
      open: undefined,
      blocks: ['details'],
    });
  });

  it('keeps the device guardrails for their lock screen message where Windows MDM is on', () => {
    useFeatureFlagsStore.setState({ flags: { roles: true, 'windows-mdm': true }, isLoaded: true });
    expect(editAs(everythingBut('SETTINGS_VIEW', 'REMOTE_SESSIONS_VIEW'), 'device-guardrails')).toEqual({
      tabs: ['details', 'device-guardrails'],
      open: 'device-guardrails',
      blocks: ['details', 'device guardrails'],
    });
  });

  it('mounts no AI block a person may not see while only the roles flag is out', () => {
    useFeatureFlagsStore.getState().reset();
    expect(editAs(everythingBut('SETTINGS_VIEW')).blocks).toEqual(['details', 'device guardrails']);
    // The device guardrails may still hold the message, so they wait in place, in a loading scope that asks for nothing.
    expect(editAs(everythingBut('REMOTE_SESSIONS_VIEW')).blocks).toEqual([
      'details',
      'ai configuration',
      'ai guardrails',
      'device guardrails',
    ]);
  });
});
