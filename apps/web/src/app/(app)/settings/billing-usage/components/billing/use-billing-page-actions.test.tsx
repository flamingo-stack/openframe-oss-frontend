/**
 * The header's "Undo Downgrade": offered exactly when the backend's `cancelPendingDowngrade` has something to undo —
 * the package in force carries an end date (`hasScheduledEnd` in SubscriptionUpdateService) — and never for a
 * staged package alone, which is also how a checkout's upgrade waits on its invoice (CU-17tkuw60vqu).
 *
 * And who may use the header at all: Billing Manage, over the real gates (CU-17tkuw6jdt6).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { useBillingPageActions_subscription$key } from '@/__generated__/useBillingPageActions_subscription.graphql';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { OpenframeProduct, SubscriptionProductStatus, SubscriptionStatus } from '@/generated/schema-enums';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { type BillingPageActions, useBillingPageActions } from './use-billing-page-actions';

const commit = vi.fn();

const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);

// The `graphql` tag needs the Relay transform, which vitest has no equivalent of;
// a fragment read hands back the record it was given.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useFragment: (_fragment: unknown, ref: unknown) => ref,
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
  useMutation: () => [commit, false],
  useRelayEnvironment: () => ({}),
  commitLocalUpdate: () => {},
}));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast: vi.fn() }) }));

const option = (status: SubscriptionProductStatus, endDate: string | null) => ({
  id: `devices:${status}`,
  billingPeriod: 'MONTHLY',
  price: null,
  status,
  startDate: '2026-10-01',
  endDate,
});

const subscription = (status: SubscriptionStatus, packageOptions: ReturnType<typeof option>[]) =>
  ({
    status,
    pendingInvoices: [],
    products: [{ name: OpenframeProduct.MANAGED_DEVICES, packageOptions, payAsYouGoOption: null }],
  }) as unknown as useBillingPageActions_subscription$key;

let container: HTMLDivElement;
let root: Root;

function render(
  ref: useBillingPageActions_subscription$key,
  { readOnly = false, onManageAiBalance = null }: { readOnly?: boolean; onManageAiBalance?: (() => void) | null } = {},
): BillingPageActions {
  let result: BillingPageActions | undefined;
  function Probe() {
    result = useBillingPageActions({
      subscription: ref,
      readOnly,
      onChangePlan: () => {},
      onActivate: () => {},
      onManageAiBalance,
      onCancel: () => {},
      onRenewed: () => {},
      onUndoDowngradeSettled: () => {},
    });
    return null;
  }
  act(() => root.render(<Probe />));
  if (!result) throw new Error('the hook did not render');
  return result;
}

/** The page's two optional menu rows on, and roles on or off. */
const flags = (roles: boolean) =>
  useFeatureFlagsStore.getState().setFlags([
    { name: 'roles', enabled: roles },
    { name: 'cancel-subscription', enabled: true },
    { name: 'customer-portal', enabled: true },
  ]);

const labels = (actions: BillingPageActions) => actions.actions.map(action => action.label);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  root = createRoot(container);
  commit.mockReset();
  person.me = everythingBut();
  flags(true);
});

afterEach(() => {
  act(() => root.unmount());
  useFeatureFlagsStore.getState().reset();
});

describe('useBillingPageActions: Undo Downgrade', () => {
  it('is offered for a scheduled smaller package, and undoes it on click', () => {
    const actions = render(
      subscription(SubscriptionStatus.ACTIVE, [
        option(SubscriptionProductStatus.ACTIVE, '2026-10-31'),
        option(SubscriptionProductStatus.PENDING_ACTIVATION, null),
      ]),
    );

    expect(labels(actions)).toEqual(['Undo Downgrade']);
    act(() => actions.actions[0].onClick?.());
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('is offered for a commitment lapsing to pay-as-you-go, which stages no package', () => {
    const actions = render(
      subscription(SubscriptionStatus.ACTIVE, [option(SubscriptionProductStatus.ACTIVE, '2026-10-31')]),
    );

    expect(labels(actions)).toEqual(['Undo Downgrade']);
  });

  it('is not offered for a staged package beside a plan that renews (an upgrade waiting on its invoice)', () => {
    const actions = render(
      subscription(SubscriptionStatus.ACTIVE, [
        option(SubscriptionProductStatus.ACTIVE, null),
        option(SubscriptionProductStatus.PENDING_ACTIVATION, null),
      ]),
    );

    expect(labels(actions)).toEqual([]);
  });

  it('is gone once the downgrade has taken effect', () => {
    const actions = render(subscription(SubscriptionStatus.ACTIVE, [option(SubscriptionProductStatus.ACTIVE, null)]));

    expect(labels(actions)).toEqual([]);
  });

  it('gives way to Renew Subscription on a scheduled cancellation', () => {
    const actions = render(
      subscription(SubscriptionStatus.PENDING_CANCELLATION, [option(SubscriptionProductStatus.ACTIVE, '2026-10-31')]),
    );

    expect(labels(actions)).toEqual(['Renew Subscription']);
  });
});

describe('useBillingPageActions: who may use them', () => {
  const RENEWS = [option(SubscriptionProductStatus.ACTIVE, null)];
  const LAPSES = [option(SubscriptionProductStatus.ACTIVE, '2026-10-31')];
  /** Between them the states offer all eight actions. */
  const STATES: [string, SubscriptionStatus, typeof RENEWS, string[]][] = [
    ['active', SubscriptionStatus.ACTIVE, RENEWS, ['Change Plan', 'Customer Portal', 'Cancel Subscription']],
    [
      'with a downgrade scheduled',
      SubscriptionStatus.ACTIVE,
      LAPSES,
      ['Undo Downgrade', 'Change Plan', 'Customer Portal', 'Cancel Subscription'],
    ],
    ['on a trial', SubscriptionStatus.TRIAL, RENEWS, ['Activate Subscription', 'Customer Portal']],
    ['overdue', SubscriptionStatus.PAST_DUE, RENEWS, ['Pay Overage', 'Change Plan', 'Customer Portal']],
    ['being cancelled', SubscriptionStatus.PENDING_CANCELLATION, RENEWS, ['Renew Subscription', 'Customer Portal']],
  ];

  /** Every action drawn, in order, with what it asks for: a row's own requirement, else its group's. */
  function drawn(status: SubscriptionStatus, packages: typeof RENEWS) {
    const { actions, menuActions } = render(subscription(status, packages), { onManageAiBalance: () => {} });
    return [
      ...actions.map(action => [action.label, action.requires] as const),
      ...menuActions.flatMap(group => group.items.map(item => [item.label, item.requires ?? group.requires] as const)),
    ];
  }

  it.each(STATES)(
    'a subscription %s: all disabled with the reason without Billing Manage',
    (_name, status, packages, expected) => {
      person.me = everythingBut('BILLING_MANAGE');
      const actions = drawn(status, packages);
      expect(actions.map(([label]) => label)).toEqual(['Manage AI Balance', ...expected]);
      expect(actions.map(([, requires]) => requires)).toEqual(
        actions.map(() => ({ met: false, reason: 'Needs Manage on Billing' })),
      );
    },
  );

  it.each(STATES)(
    'a subscription %s: all enabled with it, and with roles off whatever the role',
    (_name, status, packages) => {
      expect(drawn(status, packages).every(([, requires]) => requires?.met)).toBe(true);
      flags(false);
      person.me = everythingBut('BILLING_MANAGE');
      expect(drawn(status, packages).every(([, requires]) => requires?.met)).toBe(true);
    },
  );

  it("asks nothing of the desktop build's one way out, whatever the role", () => {
    person.me = everythingBut('BILLING_MANAGE');
    const { actions, menuActions } = render(subscription(SubscriptionStatus.ACTIVE, RENEWS), { readOnly: true });
    expect(actions.map(action => [action.label, action.requires])).toEqual([['Manage Billing', undefined]]);
    expect(menuActions).toEqual([]);
  });
});
