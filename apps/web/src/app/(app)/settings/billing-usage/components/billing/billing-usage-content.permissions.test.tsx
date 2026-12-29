/**
 * The dialogs of Billing & Usage need Billing Manage (RBAC, CU-17tkuw6jdt6), over the real gates: with Billing View
 * alone the address opens none, and one left open goes when the permission is taken away. The page's parts are stubs.
 */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { billingUsageContentQuery$data } from '@/__generated__/billingUsageContentQuery.graphql';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { MANAGE_AI_BALANCE_ACTION } from '@/lib/routes';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { BillingUsageScreen } from './billing-usage-content';

const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);

interface Header {
  onChangePlan: () => void;
  onActivate: () => void;
  onCancel: () => void;
}
const page = vi.hoisted(() => ({ action: '', header: null as Header | null }));
const { nothing } = vi.hoisted(() => ({ nothing: () => null }));

vi.mock('react-relay', () => ({ graphql: () => ({}), readInlineData: () => ({}), useLazyLoadQuery: vi.fn() }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useApiParams: () => ({ params: { action: page.action }, setParam: vi.fn() }),
}));
vi.mock('./use-billing-page-actions', () => ({
  useBillingPageActions: (header: Header) => {
    page.header = header;
    return { actions: null, menuActions: null };
  },
}));
vi.mock('./billing-page-frame', () => ({
  BillingPageFrame: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock('./billing-sections', () => ({ BillingSections: () => <p>figures</p> }));
vi.mock('./paid-ai-tokens-card', () => ({ PaidAiTokensCard: nothing }));
vi.mock('./ai-balance-alert', () => ({ AiBalanceAlert: nothing }));
vi.mock('./token-balances', () => ({ TokenBalances: nothing }));
vi.mock('../ai-balance/auto-top-up-island', () => ({ AutoTopUpIsland: nothing }));
vi.mock('../ai-balance/manage-ai-balance-modal', () => ({
  ManageAiBalanceModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <i>Manage AI Balance</i> : null),
}));
vi.mock('../plan/upgrade-plan-modal', () => ({
  UpgradePlanModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <i>Change Plan</i> : null),
}));
vi.mock('../plan/activate-subscription-modal', () => ({
  ActivateSubscriptionModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <i>Activate Subscription</i> : null),
}));
vi.mock('../cancel/cancel-subscription-flow', () => ({ CancelSubscriptionFlow: () => <i>Cancel Subscription</i> }));

const DATA = {
  billingPlan: { id: 'plan' },
  subscription: { id: 'sub', status: 'ACTIVE', products: [{ name: 'AI_ASSISTANCE' }, { name: 'MANAGED_DEVICES' }] },
} as unknown as billingUsageContentQuery$data;
const VIEW_ONLY = everythingBut('BILLING_MANAGE');

let container: HTMLDivElement;
let root: Root;

const roles = (enabled: boolean) => useFeatureFlagsStore.getState().setFlags([{ name: 'roles', enabled }]);

/** The dialogs on the page; its figures are there whoever looks. */
function dialogs(): string[] {
  act(() => root.render(<BillingUsageScreen data={DATA} onRefetch={vi.fn()} />));
  expect(container.querySelector('p')?.textContent).toBe('figures');
  return [...container.querySelectorAll('i')].map(dialog => dialog.textContent ?? '');
}

beforeEach(() => {
  person.me = everythingBut();
  page.action = '';
  roles(true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.getState().reset();
});

describe('the link to Manage AI Balance', () => {
  beforeEach(() => {
    page.action = MANAGE_AI_BALANCE_ACTION;
  });

  it('opens the page alone with Billing View only', () => {
    person.me = VIEW_ONLY;
    expect(dialogs()).toEqual([]);
  });

  it('opens the dialog with Billing Manage, and with roles off whatever the role', () => {
    expect(dialogs()).toEqual(['Manage AI Balance']);
    roles(false);
    person.me = VIEW_ONLY;
    expect(dialogs()).toEqual(['Manage AI Balance']);
  });
});

describe('a dialog left open when Billing Manage is taken away', () => {
  it.each([
    ['Change Plan', () => page.header?.onChangePlan()],
    ['Activate Subscription', () => page.header?.onActivate()],
    ['Cancel Subscription', () => page.header?.onCancel()],
  ])('%s goes', (dialog, open) => {
    expect(dialogs()).toEqual([]);
    act(open);
    expect(dialogs()).toEqual([dialog]);
    person.me = VIEW_ONLY;
    expect(dialogs()).toEqual([]);
  });
});
