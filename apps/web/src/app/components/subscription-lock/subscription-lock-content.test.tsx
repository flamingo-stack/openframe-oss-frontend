/**
 * What stands in place of the app while the workspace is locked, by who looks and on which build (RBAC,
 * CU-17tkuw6jdt6), over the real gates. A role with Billing View and no Manage reads what is owed and is told who can
 * act: no plan to choose, no payment to start. The paywall itself is a stub.
 */
import { act, lazy, Suspense } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLogoutConfirmStore } from '@/app/(auth)/auth/stores/logout-confirm-store';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { InvoiceStatus, SubscriptionStatus } from '@/generated/schema-enums';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { SubscriptionLockContent } from './subscription-lock-content';

const { person, workspace, build, read } = vi.hoisted(() => ({
  person: { me: null } as TestPerson,
  workspace: { status: '' },
  build: { hidden: false, readOnly: false },
  read: vi.fn(),
}));

vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
// Asked only with roles off, where billing is for owners and admins.
vi.mock('@/app/hooks/use-admin-gate', () => ({ useAdminGate: () => 'admin' }));
vi.mock('next/dynamic', () => ({ default: (load: Parameters<typeof lazy>[0]) => lazy(load) }));
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useLazyLoadQuery: read,
  useFragment: (_fragment: unknown, ref: unknown) => ref,
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
}));
vi.mock('@/lib/billing-visibility', () => ({
  isBillingHidden: () => build.hidden,
  isBillingReadOnly: () => build.readOnly,
  openBillingInBrowser: vi.fn(),
}));
vi.mock('./subscription-guard', () => ({ useSubscriptionLock: () => workspace }));
vi.mock('./billing-deadline-notice', () => ({ BillingDeadlineNotice: () => null }));
vi.mock('@/app/(app)/settings/billing-usage/components/plan/subscription-settings-view', () => ({
  SubscriptionSettingsView: ({ loading }: { loading: boolean }) => <h1>{loading ? 'paywall, loading' : 'paywall'}</h1>,
}));
vi.mock('@/app/(app)/settings/components/delete-account-modal', () => ({
  DeleteAccountModal: ({ open }: { open: boolean }) => (open ? <i>delete account</i> : null),
}));
vi.mock('@/app/components/shared/contact-support-modal', () => ({ BillingContactSupportModal: () => null }));

const STRIPE = 'https://invoice.stripe.com/i/owed';
const OWED = {
  id: 'inv',
  invoiceNumber: 'INV-7',
  status: InvoiceStatus.OPEN as InvoiceStatus,
  amountDue: 120,
  dueDate: '2026-12-01',
  createdAt: '2026-11-01',
  hostedInvoiceUrl: STRIPE,
};
const PAID = { ...OWED, id: 'paid', invoiceNumber: 'INV-6', status: InvoiceStatus.PAID };

const VIEW_ONLY = everythingBut('BILLING_MANAGE');
const NO_BILLING = everythingBut('BILLING_VIEW', 'BILLING_MANAGE');
const INACTIVE = 'Workspace access is inactive';
const ASKS = 'Your workspace administrator can restore access for your team.';

let container: HTMLDivElement;
let root: Root;

const roles = (enabled: boolean) => act(() => useFeatureFlagsStore.getState().setFlags([{ name: 'roles', enabled }]));

async function render(status: SubscriptionStatus, invoices: (typeof OWED)[] = []): Promise<string> {
  workspace.status = status;
  read.mockReturnValue({ subscription: { id: 'sub', pendingInvoices: invoices } });
  await act(async () =>
    root.render(
      <Suspense>
        <SubscriptionLockContent />
      </Suspense>,
    ),
  );
  await vi.waitFor(() => expect(container.querySelector('h1')).not.toBeNull());
  return container.textContent ?? '';
}
const title = () => container.querySelector('h1')?.textContent;
const control = (label: string) =>
  [...container.querySelectorAll<HTMLElement>('a, button')].find(element => element.textContent === label);

const press = (label: string) => act(() => control(label)?.click());
const rowLink = () => container.querySelector('a[aria-label="Open invoice INV-7"]')?.getAttribute('href');

/** Pay Invoice drawn disabled, leading nowhere, its reason in a box the keyboard reaches. */
function expectPayRefused() {
  const pay = control('Pay Invoice');
  expect(pay).toBeInstanceOf(HTMLButtonElement);
  expect((pay as HTMLButtonElement).disabled).toBe(true);
  expect(pay?.closest('span[tabindex="0"]')).not.toBeNull();
}

beforeEach(() => {
  person.me = everythingBut();
  build.hidden = false;
  build.readOnly = false;
  read.mockReset();
  roles(true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.getState().reset();
  useLogoutConfirmStore.getState().close();
});

describe.each([SubscriptionStatus.TRIAL_EXPIRED, SubscriptionStatus.CANCELED])(
  'a workspace with no plan (%s)',
  status => {
    it('names who can restore it with Billing View alone, and offers no plan', async () => {
      person.me = VIEW_ONLY;
      expect(await render(status, [PAID])).toContain(ASKS);
      expect(title()).toBe(INACTIVE);
      expect(control('Pay Invoice')).toBeUndefined();
    });

    it('still shows the invoice it owes with Billing View alone: open to read, not to pay', async () => {
      person.me = VIEW_ONLY;
      const text = await render(status, [OWED, PAID]);
      expect(text).toContain('You have an unpaid invoice.');
      expect(text).toContain('INV-7');
      expect(text).not.toContain('INV-6');
      expectPayRefused();
      expect(rowLink()).toBe(STRIPE);
    });

    it('keeps the ways out with Billing View alone: check again, log out, delete the account', async () => {
      person.me = VIEW_ONLY;
      await render(status);
      expect((control('Check Again') as HTMLButtonElement).disabled).toBe(false);
      press('Log Out');
      expect(useLogoutConfirmStore.getState().isOpen).toBe(true);
      press('Delete My Account');
      expect(container.querySelector('i')?.textContent).toBe('delete account');
    });

    it('is the paywall with Billing Manage, and with roles off for an admin', async () => {
      await render(status);
      expect(title()).toBe('paywall');
      roles(false);
      person.me = VIEW_ONLY;
      await render(status);
      expect(title()).toBe('paywall');
    });
  },
);

describe.each([SubscriptionStatus.PAST_DUE, SubscriptionStatus.SUSPENDED])('a workspace in debt (%s)', status => {
  it('shows the invoices with Billing View alone and asks the administrator to pay', async () => {
    person.me = VIEW_ONLY;
    const text = await render(status, [OWED]);
    expect(text).toContain('INV-7');
    expect(text).toContain('Ask your workspace administrator to pay the outstanding balance to restore access.');
    expect(text).not.toContain('to restore access instantly');
    expectPayRefused();
    expect(rowLink()).toBe(STRIPE);
  });

  it('is paid from here with Billing Manage', async () => {
    const text = await render(status, [OWED]);
    expect(text).toContain('Pay the outstanding balance to restore access instantly.');
    expect(control('Pay Invoice')?.getAttribute('href')).toBe(STRIPE);
  });
});

describe('whoever looks, whatever the state', () => {
  const STATES = [SubscriptionStatus.CANCELED, SubscriptionStatus.PAST_DUE];

  it.each(STATES)('reads and offers nothing of billing without Billing View (%s)', async status => {
    person.me = NO_BILLING;
    expect(await render(status, [OWED])).toContain(ASKS);
    expect(read).not.toHaveBeenCalled();
    expect(control('Pay Invoice')).toBeUndefined();
  });

  it('waits for the role as the paywall, with nothing to press and nothing read', async () => {
    person.me = null;
    await render(SubscriptionStatus.CANCELED, [OWED]);
    expect(title()).toBe('paywall, loading');
    await render(SubscriptionStatus.PAST_DUE, [OWED]);
    expect((control('Pay Invoice') as HTMLButtonElement).disabled).toBe(true);
    expect(read).not.toHaveBeenCalled();
  });

  it.each([
    ['the role may change billing', everythingBut()],
    ['the role may only read it', VIEW_ONLY],
  ])('keeps the app builds as they are when %s', async (_role, me) => {
    person.me = me;
    build.readOnly = true;
    expect(await render(SubscriptionStatus.CANCELED, [OWED])).toContain('Billing is managed in the browser.');
    expect(control('Manage Billing')).toBeDefined();
    build.hidden = true;
    expect(await render(SubscriptionStatus.CANCELED, [OWED])).toContain(ASKS);
    expect(control('Manage Billing')).toBeUndefined();
    expect(read).not.toHaveBeenCalled();
  });
});
