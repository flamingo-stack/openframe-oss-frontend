/**
 * The paywall's CTA under the `billing-activation` flag: the checkout flow
 * locks while the flag is off, the in-place plan update does not.
 */
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenframeProduct, UpdateAction } from '@/generated/schema-enums';
import { SubscriptionSubmitButton } from './subscription-submit-button';

const spies = vi.hoisted(() => ({
  activationEnabled: true,
  countryStep: 'on' as 'loading' | 'on' | 'off',
  createCheckout: vi.fn(),
  updateSubscription: vi.fn(),
}));

vi.mock('@/app/hooks/use-feature-flag', () => ({
  useFeatureFlag: (name: string) => name === 'billing-activation' && spies.activationEnabled,
  useFeatureFlagGate: (name: string) => (name === 'billing-country-step' ? spies.countryStep : 'off'),
}));
// Both mutations are Relay-backed: their `graphql` tags need the Relay transform,
// which vitest has no equivalent of. Neither is under test.
vi.mock('./use-create-checkout-session', () => ({
  useCreateCheckoutSession: () => ({ mutate: spies.createCheckout, isPending: false }),
}));
vi.mock('./use-update-subscription', () => ({
  useUpdateSubscription: () => ({ mutate: spies.updateSubscription, isPending: false }),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: vi.fn(), dismiss: vi.fn() }),
}));

// The lib measures text for truncation tooltips; jsdom has no ResizeObserver.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

const CHECKOUT_PRODUCTS = [{ productName: OpenframeProduct.MANAGED_DEVICES, packageOptionId: 'devices-25' }];
const PACKAGE_UPDATES = [
  { action: UpdateAction.ADD, packageOptionId: 'devices-50', productName: OpenframeProduct.MANAGED_DEVICES },
];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  spies.activationEnabled = true;
  spies.countryStep = 'on';
  vi.clearAllMocks();
});

function render(element: ReactElement): HTMLButtonElement {
  act(() => root.render(element));
  const button = container.querySelector('button');
  if (!button) throw new Error('no button rendered');
  return button;
}

describe('SubscriptionSubmitButton under the billing-activation flag', () => {
  it('starts a checkout while the flag is on', () => {
    const button = render(
      <SubscriptionSubmitButton
        needsCheckout
        packageUpdates={[]}
        checkoutProducts={CHECKOUT_PRODUCTS}
        hasInvalidCustom={false}
        label="Pay $10 and activate"
        checkout={{ billingCountry: 'GB' }}
      />,
    );
    expect(button.disabled).toBe(false);
    act(() => button.click());
    expect(spies.createCheckout).toHaveBeenCalledTimes(1);
  });

  it('locks the checkout while the flag is off, with the plan still on screen', () => {
    spies.activationEnabled = false;
    const button = render(
      <SubscriptionSubmitButton
        needsCheckout
        packageUpdates={[]}
        checkoutProducts={CHECKOUT_PRODUCTS}
        hasInvalidCustom={false}
        label="Pay $10 and activate"
        checkout={{ billingCountry: 'GB' }}
      />,
    );
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain('Pay $10 and activate');
    act(() => button.click());
    expect(spies.createCheckout).not.toHaveBeenCalled();
  });

  it('leaves an in-place plan update alone: a paid subscription is not an activation', () => {
    spies.activationEnabled = false;
    const button = render(
      <SubscriptionSubmitButton
        needsCheckout={false}
        packageUpdates={PACKAGE_UPDATES}
        checkoutProducts={[]}
        hasInvalidCustom={false}
        label="Pay $10 and activate"
      />,
    );
    expect(button.disabled).toBe(false);
    act(() => button.click());
    expect(spies.updateSubscription).toHaveBeenCalledTimes(1);
  });
});

describe('SubscriptionSubmitButton label', () => {
  it("says what the billing page's plan change does: nothing is paid on that click", () => {
    const button = render(
      <SubscriptionSubmitButton
        needsCheckout={false}
        packageUpdates={PACKAGE_UPDATES}
        checkoutProducts={[]}
        hasInvalidCustom={false}
        label="Confirm Change"
      />,
    );
    expect(button.textContent).toContain('Confirm Change');
  });
});

describe('SubscriptionSubmitButton checkout input', () => {
  const checkout = (tokenAmountUsd: number | null, autoTopUpEnabled: boolean) => {
    const button = render(
      <SubscriptionSubmitButton
        needsCheckout
        packageUpdates={[]}
        checkoutProducts={CHECKOUT_PRODUCTS}
        hasInvalidCustom={false}
        label="Pay $10 and activate"
        checkout={{ tokenAmountUsd, autoTopUpEnabled, billingCountry: 'GB' }}
      />,
    );
    act(() => button.click());
    return spies.createCheckout.mock.calls[0][0];
  };

  it('sends the top-up and its switch together', () => {
    expect(checkout(50, true)).toEqual({
      products: CHECKOUT_PRODUCTS,
      tokenAmountUsd: 50,
      autoTopUpEnabled: true,
      billingCountry: 'GB',
    });
  });

  it.each([null, 0])('never sends auto top-up on beside no amount (%s): "Don\'t top up"', amount => {
    const input = checkout(amount, true);
    expect(input.tokenAmountUsd).toBeUndefined();
    expect(input.autoTopUpEnabled).toBeUndefined();
  });
});

describe('SubscriptionSubmitButton press', () => {
  it('reports every press, one refused for a missing country included', () => {
    const onPress = vi.fn();
    const button = render(
      <SubscriptionSubmitButton
        needsCheckout
        packageUpdates={[]}
        checkoutProducts={CHECKOUT_PRODUCTS}
        hasInvalidCustom={false}
        label="Pay $10 and activate"
        checkout={{ billingCountry: null, onPress }}
      />,
    );
    act(() => button.click());
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(spies.createCheckout).not.toHaveBeenCalled();
  });
});

describe('SubscriptionSubmitButton billing country', () => {
  it('stays pressable without a country, and the press asks for one instead of checking out', () => {
    const onCountryMissing = vi.fn();
    const button = render(
      <SubscriptionSubmitButton
        needsCheckout
        packageUpdates={[]}
        checkoutProducts={CHECKOUT_PRODUCTS}
        hasInvalidCustom={false}
        label="Pay $10 and activate"
        checkout={{ billingCountry: null, onCountryMissing }}
      />,
    );
    expect(button.disabled).toBe(false);
    act(() => button.click());
    expect(onCountryMissing).toHaveBeenCalledTimes(1);
    expect(spies.createCheckout).not.toHaveBeenCalled();
  });

  it('checks out with the country once there is one', () => {
    const onCountryMissing = vi.fn();
    const button = render(
      <SubscriptionSubmitButton
        needsCheckout
        packageUpdates={[]}
        checkoutProducts={CHECKOUT_PRODUCTS}
        hasInvalidCustom={false}
        label="Pay $10 and activate"
        checkout={{ billingCountry: 'DE', onCountryMissing }}
      />,
    );
    act(() => button.click());
    expect(onCountryMissing).not.toHaveBeenCalled();
    expect(spies.createCheckout.mock.calls[0][0].billingCountry).toBe('DE');
  });

  it('does not ask for one on an in-place plan update', () => {
    const button = render(
      <SubscriptionSubmitButton
        needsCheckout={false}
        packageUpdates={PACKAGE_UPDATES}
        checkoutProducts={[]}
        hasInvalidCustom={false}
        label="Pay $10 and activate"
      />,
    );
    expect(button.disabled).toBe(false);
  });
});

describe('SubscriptionSubmitButton under the billing-country-step flag', () => {
  const press = (billingCountry: 'GB' | null) => {
    const button = render(
      <SubscriptionSubmitButton
        needsCheckout
        packageUpdates={[]}
        checkoutProducts={CHECKOUT_PRODUCTS}
        hasInvalidCustom={false}
        label="Pay $10 and activate"
        checkout={{ billingCountry }}
      />,
    );
    act(() => button.click());
    return button;
  };

  it('checks out as before while the flag is off: no country asked, none sent', () => {
    spies.countryStep = 'off';
    const button = press(null);
    expect(button.disabled).toBe(false);
    expect(spies.createCheckout.mock.calls[0][0].billingCountry).toBeUndefined();
  });

  it('sends nothing the backend may not know even when a country is held, while the flag is off', () => {
    spies.countryStep = 'off';
    press('GB');
    expect(spies.createCheckout.mock.calls[0][0].billingCountry).toBeUndefined();
  });

  it('waits while the flag has not answered', () => {
    spies.countryStep = 'loading';
    const button = press('GB');
    expect(button.disabled).toBe(true);
    expect(spies.createCheckout).not.toHaveBeenCalled();
  });
});
