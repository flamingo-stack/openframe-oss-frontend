/**
 * The bars the backend's billing notices raise (CU-17tkuw64a3x): the trial bar from TRIAL_ENDING, the auto top-up
 * bar from AUTO_TOP_UP_DISABLED, each with the event its dismissal names; the declined-payment bar from
 * PAYMENT_FAILED (CU-17tkuw6f2cg), which has no dismissal; nothing for an empty list, which is what the backend
 * serves while its notifications flag is off.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AutoTopUpDisabledReason,
  BillingNoticePaymentFor,
  BillingNoticeSeverity,
  BillingNoticeType,
} from '@/generated/schema-enums';
import { formatCurrency } from '@/lib/format-currency';
import { formatDate } from '@/lib/format-date';
import { asInstant } from '@/lib/graphql-scalars';
import {
  AutoTopUpDisabledBar,
  BillingNoticesHydrator,
  type NoticeBarsState,
  PaymentFailedBar,
  paymentFailedTitle,
  TrialEndingBar,
} from './billing-bars';
import type { BillingNotice } from './billing-notices/use-billing-notices';

// The `graphql` tag needs the Relay transform, which vitest has no equivalent of.
vi.mock('react-relay', () => ({ graphql: () => ({}), useLazyLoadQuery: () => ({}) }));

const notices = vi.hoisted(() => ({ current: [] as BillingNotice[] }));
vi.mock('./billing-notices/use-billing-notices', () => ({
  useBillingNotices: () => notices.current,
  findNotice: (list: readonly BillingNotice[], type: string) => list.find(notice => notice.type === type) ?? null,
}));

const notice = (overrides: Partial<BillingNotice>): BillingNotice => ({
  type: BillingNoticeType.TRIAL_ENDING,
  eventKey: 'event',
  severity: BillingNoticeSeverity.WARNING,
  amountDue: null,
  suspensionDate: null,
  deletionDate: null,
  trialEndDate: null,
  reason: null,
  failedAt: null,
  paymentUrl: null,
  paymentFor: null,
  ...overrides,
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

function hydrate(list: BillingNotice[]): NoticeBarsState {
  notices.current = list;
  let state: NoticeBarsState | null = null;
  act(() =>
    root.render(
      <BillingNoticesHydrator
        onResolved={next => {
          state = next;
        }}
      />,
    ),
  );
  if (!state) throw new Error('the hydrator reported nothing');
  return state;
}

describe('BillingNoticesHydrator', () => {
  it('raises no bar for an empty list', () => {
    expect(hydrate([])).toEqual({ paymentFailed: null, trial: null, autoTopUpDisabled: null });
  });

  it("raises the trial bar with the notice's end date and event", () => {
    const trialEndDate = asInstant('2026-11-27T14:45:11.687Z');
    expect(hydrate([notice({ eventKey: 'trial-1', trialEndDate })]).trial).toEqual({
      trialEndDate,
      eventKey: 'trial-1',
    });
  });

  it('raises the auto top-up bar with its reason and event', () => {
    const state = hydrate([
      notice({
        type: BillingNoticeType.AUTO_TOP_UP_DISABLED,
        eventKey: 'charge-9',
        reason: AutoTopUpDisabledReason.AUTHENTICATION_ABANDONED,
      }),
    ]);
    expect(state.autoTopUpDisabled).toEqual({
      reason: AutoTopUpDisabledReason.AUTHENTICATION_ABANDONED,
      eventKey: 'charge-9',
    });
    expect(state.trial).toBeNull();
  });
});

const failedAt = asInstant('2026-12-04T09:30:00Z');
const declined = (overrides: Partial<BillingNotice> = {}) =>
  notice({
    type: BillingNoticeType.PAYMENT_FAILED,
    eventKey: 'in_1',
    amountDue: 480,
    failedAt,
    paymentUrl: 'https://invoice.stripe.com/i/acct_1/in_1',
    paymentFor: BillingNoticePaymentFor.PLAN,
    ...overrides,
  });

describe('BillingNoticesHydrator, PAYMENT_FAILED', () => {
  it('raises the declined-payment bar with the amount, date, payment page and what was paid for', () => {
    expect(hydrate([declined()]).paymentFailed).toEqual({
      amountDue: 480,
      failedAt,
      paymentUrl: 'https://invoice.stripe.com/i/acct_1/in_1',
      paymentFor: BillingNoticePaymentFor.PLAN,
    });
  });

  it('takes the first notice, the newest failure the backend sends', () => {
    const state = hydrate([
      declined({ eventKey: 'in_new', amountDue: 50, paymentFor: BillingNoticePaymentFor.AI_TOKENS }),
      declined({ eventKey: 'in_old' }),
    ]);
    expect(state.paymentFailed?.amountDue).toBe(50);
    expect(state.paymentFailed?.paymentFor).toBe(BillingNoticePaymentFor.AI_TOKENS);
  });
});

describe('PaymentFailedBar', () => {
  it('says the plan keeps OpenFrame working', () => {
    expect(paymentFailedTitle(declined())).toBe(
      `Your payment of ${formatCurrency(480)} was declined on ${formatDate(failedAt)}. Pay the invoice to keep OpenFrame working.`,
    );
  });

  it('says a token purchase keeps the AI agents working', () => {
    expect(paymentFailedTitle(declined({ amountDue: 50, paymentFor: BillingNoticePaymentFor.AI_TOKENS }))).toBe(
      `Your payment of ${formatCurrency(50)} was declined on ${formatDate(failedAt)}. Pay the invoice to keep your AI agents working.`,
    );
  });

  it('leaves out what the notice does not carry', () => {
    expect(paymentFailedTitle(declined({ amountDue: null, failedAt: null, paymentFor: null }))).toBe(
      'Your payment was declined. Pay the invoice to keep OpenFrame working.',
    );
  });

  it("links Pay Invoice to Stripe's invoice page in a new tab, with no dismiss", () => {
    act(() => root.render(<PaymentFailedBar notice={declined()} onOpenBilling={vi.fn()} />));
    const link = [...container.querySelectorAll('a')].find(a => a.textContent?.includes('Pay Invoice'));
    expect(link?.getAttribute('href')).toBe('https://invoice.stripe.com/i/acct_1/in_1');
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(container.querySelector('[aria-label^="Dismiss"]')).toBeNull();
  });

  it('sends Pay Invoice to Billing & Usage when there is no payment page', () => {
    const onOpenBilling = vi.fn();
    act(() => root.render(<PaymentFailedBar notice={declined({ paymentUrl: null })} onOpenBilling={onOpenBilling} />));
    const button = [...container.querySelectorAll('button')].find(b => b.textContent?.includes('Pay Invoice'));
    act(() => button?.click());
    expect(onOpenBilling).toHaveBeenCalledOnce();
  });
});

describe('AutoTopUpDisabledBar', () => {
  it('says why the system switched it off, and dismisses', () => {
    const onDismiss = vi.fn();
    act(() =>
      root.render(
        <AutoTopUpDisabledBar
          reason={AutoTopUpDisabledReason.PAYMENT_FAILED}
          onManage={vi.fn()}
          onDismiss={onDismiss}
        />,
      ),
    );
    expect(container.textContent).toContain('the last automatic charge was declined');
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Dismiss auto top-up notice"]')?.click());
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});

describe('TrialEndingBar', () => {
  it('states the date the trial ends, as the trial email does', () => {
    const trialEndDate = asInstant('2026-11-27T14:45:11.687Z');
    act(() => root.render(<TrialEndingBar trialEndDate={trialEndDate} onActivate={vi.fn()} onDismiss={vi.fn()} />));
    expect(container.textContent).toContain(`Your free trial ends on ${formatDate(trialEndDate)}.`);
  });
});
