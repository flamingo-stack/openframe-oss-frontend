/**
 * The paywall over its real readers (CU-17tkuw6hg0u): the amounts of each plan, the AI credit each asks for, what the
 * pay button sends, and the "What's holding you back?" question in its place.
 */
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({
  router: { push: () => undefined, replace: () => undefined, back: () => undefined, prefetch: () => undefined },
  toast: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => env.router,
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});
vi.mock('@/app/hooks/use-feature-flag', async importOriginal => ({
  ...(await importOriginal<object>()),
  useFeatureFlagGate: () => 'on',
  useFeatureFlag: () => true,
}));
vi.mock('@/lib/country-from-time-zone', () => ({ browserCountry: () => 'US' }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useToast: () => ({ toast: env.toast, dismiss: vi.fn() }),
}));

import { noop } from '@/app/components/shared/no-next-page';
import { droppedPageHarness, messages } from '@/app/hooks/dropped-page.fixtures';
import { loadArtifacts } from '@/app/hooks/relay-artifacts.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { SubscriptionStatus } from '@/generated/schema-enums';
import { ActivateSubscriptionModal } from './activate-subscription-modal';

const BILLING_PLAN = {
  products: [
    {
      name: 'MANAGED_DEVICES',
      unitSize: 1,
      payAsYouGoOption: { id: 'payg', price: 1, priceTiers: [{ from: 1 }] },
      packageOptions: [{ id: 'year', billingPeriod: 'YEARLY', priceTiers: [{ from: 1, unitPrice: 0.8 }] }],
    },
    {
      name: 'AI_ASSISTANCE',
      unitSize: 1_000_000,
      payAsYouGoOption: null,
      packageOptions: [{ id: 'bank', billingPeriod: 'UNLIMITED', price: 10 }],
    },
  ],
};

let usage = { activeDevices: 2, inactiveDevices: 1, purchasedTokensRemaining: 0, purchasedTokensRemainingUsd: 0 };
let purchaseRequired = true;
let feedbackAccepted = true;

const harness = droppedPageHarness({
  answers: {
    activateSubscriptionModalQuery: () => ({
      billingPlan: BILLING_PLAN,
      subscription: { activationTokenPurchaseRequired: purchaseRequired, usage },
    }),
    useSendPaywallFeedbackMutation: () => ({ sendPaywallFeedback: feedbackAccepted }),
  },
});

const drawn = () => document.body.textContent ?? '';
const capture = vi.fn();

beforeAll(async () => {
  await loadArtifacts();
});
beforeEach(() => {
  stubLayoutApis();
  vi.stubGlobal('open', () => null);
  (window as unknown as { posthog?: unknown }).posthog = { capture };
  usage = { activeDevices: 2, inactiveDevices: 1, purchasedTokensRemaining: 0, purchasedTokensRemainingUsd: 0 };
  purchaseRequired = true;
  feedbackAccepted = true;
  harness.setup();
});
afterEach(() => {
  harness.teardown();
  delete (window as unknown as { posthog?: unknown }).posthog;
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function open(status: SubscriptionStatus = SubscriptionStatus.TRIAL) {
  await harness.show(<ActivateSubscriptionModal isOpen status={status} onClose={noop} />);
  await harness.settleUntil(() => /Pay \$[\d.,]+ and activate/.test(drawn()));
}

function control(selector: string, text: string): HTMLElement {
  const found = [...document.querySelectorAll<HTMLElement>(selector)].find(node => node.textContent?.includes(text));
  if (!found) throw new Error(`No ${selector} "${text}" in: ${drawn()}`);
  return found;
}
const press = (text: string) => act(async () => control('button', text).click());
const pickPlan = (title: string) => act(async () => control('label', title).click());

/** Types as a user does: React listens to the native setter's input event. */
async function type(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const fieldOf = <T extends HTMLElement>(selector: string) => {
  const field = document.querySelector<T>(selector);
  if (!field) throw new Error(`No ${selector}`);
  return field;
};
const events = () => capture.mock.calls.map(([name, properties]) => [name, properties]);

describe('the paywall amounts', () => {
  it('prices a small fleet from the minimum, on both plans', async () => {
    await open();
    expect(messages(harness.state.errors)).toEqual([]);
    expect(drawn()).toContain("You have 3 devices. Pick a plan to see what you'll pay.");
    expect(drawn()).toContain('$10 a month minimum, covers up to 10 devices');
    expect(drawn()).toContain('$96 a year minimum, covers up to 10 devices');
    expect(drawn()).toContain('Annual, save 20%');
    expect(drawn()).toContain('From $10');
    expect(drawn()).toContain('10 for $10, then $1 each');
    expect(drawn()).toContain('10M free, then your credit');
    expect(drawn()).toContain('Pay $10 and activate');

    await pickPlan('Annual');
    expect(drawn()).toContain('10 devices × $0.80 × 12 months');
    expect(drawn()).toContain('From $0');
    expect(drawn()).toContain('$1 each a month');
    expect(drawn()).toContain('25M free, then credit');
    expect(drawn()).toContain('Pay $96 and activate');
  });

  it('prices a fleet over the minimum by its own count, the offline devices included', async () => {
    usage = { ...usage, activeDevices: 8, inactiveDevices: 17 };
    await open();
    expect(drawn()).toContain('You have 25 devices.');
    expect(drawn()).toContain('10-device minimum');
    expect(drawn()).toContain('About $25');
    expect(drawn()).toContain('25 now, $1 each');

    await pickPlan('Annual');
    expect(drawn()).toContain('Pay $240 and activate');
    const count = fieldOf<HTMLInputElement>('input[aria-label="Number of devices"]');
    await type(count, '30');
    expect(drawn()).toContain('Pay $288 and activate');
    expect(drawn()).toContain('From $0');
    expect(drawn()).not.toContain(' now, $1 each a month');
    await type(count, '10');
    expect(drawn()).toContain('About $15');
    expect(drawn()).toContain('15 now, $1 each a month');
  });

  it('says the trial ends only on a trial, and that it can be cancelled only by the month', async () => {
    await open(SubscriptionStatus.TRIAL);
    expect(drawn()).toContain('Your free trial ends when you pay. Cancel anytime.');
    await pickPlan('Annual');
    expect(drawn()).toContain('Your free trial ends when you pay.');
    expect(drawn()).not.toContain('Cancel anytime.');

    await harness.show(null);
    await open(SubscriptionStatus.TRIAL_EXPIRED);
    expect(drawn()).not.toContain('Your free trial ends');
    expect(drawn()).toContain('Cancel anytime.');
  });
});

describe('the AI credit', () => {
  it('is required on a monthly plan and follows a typed amount', async () => {
    await open();
    expect(drawn()).toContain('Add $10 or more of AI credit to activate');
    expect(drawn()).toContain('Off. If your credit runs out, AI pauses and nothing is charged.');
    await press('$50');
    expect(drawn()).toContain('Pay $50 and activate');

    await press('Custom');
    const amount = fieldOf<HTMLInputElement>('input[placeholder="0"]');
    await type(amount, '5');
    expect(drawn()).toContain('Pay $5 and activate');
    expect(drawn()).not.toContain('Enter $10 or more to continue.');
    await press('Pay $5');
    expect(drawn()).toContain('Enter $10 or more to continue.');
    expect(harness.reads('useCreateCheckoutSessionMutation')).toHaveLength(0);

    await type(amount, '30');
    await act(async () => fieldOf('[role="checkbox"]').click());
    expect(drawn()).toContain('On. We add $30 each time your credit runs low.');
    await press('Pay $30');
    expect(harness.reads('useCreateCheckoutSessionMutation')[0].variables.input).toMatchObject({
      tokenAmountUsd: 30,
      autoTopUpEnabled: true,
      billingCountry: 'US',
      products: [
        { productName: 'MANAGED_DEVICES', payAsYouGoEnabled: true },
        { productName: 'AI_ASSISTANCE', payAsYouGoEnabled: false },
      ],
    });
  });

  it('is optional on a prepaid year: none picked whatever the month had, nothing to repeat', async () => {
    await open();
    await press('$20');
    await pickPlan('Annual');
    expect(drawn()).toContain('Add AI credit (optional)');
    expect(control('button', 'None').getAttribute('aria-pressed')).toBe('true');
    expect(drawn()).not.toContain('Auto top-up');
    await press('$20');
    expect(drawn()).toContain('Pay $116 and activate');
    expect(drawn()).toContain('Auto top-up');
  });

  it('is optional while purchased tokens are left, and their balance is stated', async () => {
    purchaseRequired = false;
    usage = { ...usage, purchasedTokensRemaining: 1_200_000, purchasedTokensRemainingUsd: 12 };
    await open();
    expect(drawn()).toContain('1.2M purchased tokens');
    expect(drawn()).toContain('($12.00) on your balance');
    expect(drawn()).toContain('Pay $0 and activate');
    await press('Pay $0');
    const { input } = harness.reads('useCreateCheckoutSessionMutation')[0].variables as { input: object };
    expect(input).not.toHaveProperty('tokenAmountUsd', expect.anything());
  });

  it('states no balance when the purchase is waived with nothing left', async () => {
    purchaseRequired = false;
    await open();
    expect(drawn()).toContain('Add AI credit (optional)');
    expect(drawn()).not.toContain('purchased tokens');
  });
});

describe('"Not ready to pay yet?"', () => {
  const answer = () => fieldOf<HTMLTextAreaElement>('#paywall-question');
  const send = () => press('Send');

  it('refuses an empty answer, sends one, and gives the pay button back with the plan kept', async () => {
    await open();
    await pickPlan('Annual');
    await press('Not ready to pay yet?');
    // The form focuses its field on a timer.
    await harness.settle();
    expect(document.activeElement).toBe(answer());
    expect(drawn()).not.toContain('and activate');

    await type(answer(), '   ');
    await send();
    await harness.settle();
    expect(drawn()).toContain('Write a few words first.');
    expect(harness.reads('useSendPaywallFeedbackMutation')).toHaveLength(0);

    await type(answer(), ' Too expensive ');
    await send();
    await harness.settleUntil(() => drawn().includes('Thanks, that helps us.'));
    expect(harness.reads('useSendPaywallFeedbackMutation')[0].variables).toEqual({ text: 'Too expensive' });
    expect(drawn()).toContain('Pay $96 and activate');
    expect(drawn()).not.toContain('Not ready to pay yet?');
    expect(document.activeElement?.textContent).toBe('Thanks, that helps us.');
  });

  it.each(['refused', 'failed'])('keeps the answer and the way to pay when sending is %s', async how => {
    if (how === 'refused') feedbackAccepted = false;
    else harness.state.failing.add('useSendPaywallFeedbackMutation');
    await open();
    await press('Not ready to pay yet?');
    await type(answer(), 'Need SSO');
    await send();
    await harness.settleUntil(() => env.toast.mock.calls.length > 0);
    expect(env.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't send your answer" }));
    expect(answer().value).toBe('Need SSO');

    await press('Back to payment');
    expect(drawn()).toContain('Pay $10 and activate');
    expect(document.activeElement?.textContent).toBe('Not ready to pay yet?');
  });
});

describe('what the paywall reports to PostHog', () => {
  it('names the step, the plan and the amount, never the answer', async () => {
    await open();
    await press('Pay $10');
    await press('Not ready to pay yet?');
    await type(fieldOf<HTMLTextAreaElement>('#paywall-question'), 'Secret reason');
    await press('Send');
    await harness.settleUntil(() => drawn().includes('Thanks, that helps us.'));

    const source = { surface: 'modal', subscription_status: 'TRIAL' };
    const state = { ...source, plan: 'monthly', amount_usd: 10 };
    expect(events()).toEqual([
      ['paywall_opened', source],
      ['paywall_pay_clicked', state],
      ['paywall_not_ready_opened', state],
      ['paywall_feedback_sent', state],
    ]);
    expect(JSON.stringify(capture.mock.calls)).not.toContain('Secret');
  });
});
