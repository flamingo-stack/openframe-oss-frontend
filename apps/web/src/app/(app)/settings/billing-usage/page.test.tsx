/**
 * Billing & Usage waits for access (RBAC, CU-17tkuw6jdt6), over the real gates: until the role is known the page is
 * its own loading form, which reads nothing and offers nothing; Billing View opens it, Manage or not.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import BillingUsagePage from './page';

const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('./components/billing/billing-usage-view', () => ({
  BillingUsageView: ({ loading }: { loading: boolean }) => (loading ? 'loading form' : 'page'),
}));
vi.mock('./components/billing/billing-restricted-screen', () => ({ BillingRestrictedScreen: () => 'no access' }));

const VIEW_ONLY = everythingBut('BILLING_MANAGE');

let container: HTMLDivElement;
let root: Root;

const answerFlags = () =>
  act(() =>
    useFeatureFlagsStore.getState().setFlags([
      { name: 'roles', enabled: true },
      { name: 'billings', enabled: true },
    ]),
  );

function shown(): string | null {
  act(() => root.render(<BillingUsagePage />));
  return container.textContent;
}

beforeEach(() => {
  person.me = null;
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  useFeatureFlagsStore.getState().reset();
});

it('is the loading form until both the role and the flags have answered', () => {
  expect(shown()).toBe('loading form');
  answerFlags();
  expect(shown()).toBe('loading form');
  person.me = VIEW_ONLY;
  expect(shown()).toBe('page');
});

it('opens with Billing View alone and with Manage, and not without Billing View', () => {
  answerFlags();
  for (const [me, expected] of [
    [VIEW_ONLY, 'page'],
    [everythingBut(), 'page'],
    [everythingBut('BILLING_VIEW', 'BILLING_MANAGE'), 'no access'],
  ] as const) {
    person.me = me;
    expect(shown()).toBe(expected);
  }
});
