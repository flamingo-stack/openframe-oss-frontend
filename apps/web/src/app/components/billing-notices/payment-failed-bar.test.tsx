/**
 * The declined-payment bar (CU-17tkuw6f2cg): what the PAYMENT_FAILED notice says, worded for what stops working,
 * with Pay Invoice on Stripe's invoice page and no dismiss.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BillingNoticePaymentFor } from '@/generated/schema-enums';
import { formatCurrency } from '@/lib/format-currency';
import { formatDate } from '@/lib/format-date';
import { asInstant } from '@/lib/graphql-scalars';
import { PaymentFailedBar, type PaymentFailedNotice } from './payment-failed-bar';

const navigation = vi.hoisted(() => ({ newTab: vi.fn() }));
vi.mock('@flamingo-stack/openframe-frontend-core/components/chat', () => ({
  executeNewTabNavigation: navigation.newTab,
}));

const failedAt = asInstant('2026-12-04T09:30:00Z');
const PAY_URL = 'https://invoice.stripe.com/i/acct_1/in_1';
const declined = (overrides: Partial<PaymentFailedNotice> = {}): PaymentFailedNotice => ({
  amountDue: 480,
  failedAt,
  paymentUrl: PAY_URL,
  paymentFor: BillingNoticePaymentFor.PLAN,
  ...overrides,
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  root = createRoot(container);
  navigation.newTab.mockClear();
});

afterEach(() => act(() => root.unmount()));

function render(notice: PaymentFailedNotice, onOpenBilling = vi.fn()) {
  act(() => root.render(<PaymentFailedBar notice={notice} onOpenBilling={onOpenBilling} />));
  return onOpenBilling;
}

const payButton = () =>
  [...container.querySelectorAll('a, button')].find(el => el.textContent?.includes('Pay Invoice'));

describe('PaymentFailedBar', () => {
  it('says the plan keeps OpenFrame working', () => {
    render(declined());
    expect(container.textContent).toContain(
      `Your payment of ${formatCurrency(480)} was declined on ${formatDate(failedAt)}. Pay the invoice to keep OpenFrame working.`,
    );
  });

  it('says a token purchase keeps the AI agents working', () => {
    render(declined({ amountDue: 50, paymentFor: BillingNoticePaymentFor.AI_TOKENS }));
    expect(container.textContent).toContain(
      `Your payment of ${formatCurrency(50)} was declined on ${formatDate(failedAt)}. Pay the invoice to keep your AI agents working.`,
    );
  });

  it('leaves out what the notice does not carry', () => {
    render(declined({ amountDue: null, failedAt: null, paymentFor: null }));
    expect(container.textContent).toContain('Your payment was declined. Pay the invoice to keep OpenFrame working.');
  });

  it("links Pay Invoice to Stripe's invoice page in a new tab, with no dismiss", () => {
    render(declined());
    const link = payButton();
    expect(link?.getAttribute('href')).toBe(PAY_URL);
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(container.querySelector('[aria-label^="Dismiss"]')).toBeNull();
  });

  it('sends Pay Invoice to Billing & Usage when there is no payment page', () => {
    const onOpenBilling = render(declined({ paymentUrl: null }));
    act(() => (payButton() as HTMLButtonElement | undefined)?.click());
    expect(onOpenBilling).toHaveBeenCalledOnce();
    expect(navigation.newTab).not.toHaveBeenCalled();
  });
});
