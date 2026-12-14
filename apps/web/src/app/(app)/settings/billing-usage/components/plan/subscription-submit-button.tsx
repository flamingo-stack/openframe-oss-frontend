'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useFeatureFlag, useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import type { IsoCountryCode } from '@/lib/iso-countries';
import { type ProductCheckoutInput, useCreateCheckoutSession } from './use-create-checkout-session';
import { type PackageUpdateInput, useUpdateSubscription } from './use-update-subscription';

/** The paywall's single CTA label, whichever action it ends up running. */
const SUBMIT_LABEL = 'Proceed to Payment';

/** What only a checkout sends besides the plan: the first AI top-up, its switch, and the buyer's country. */
export interface CheckoutDetails {
  /**
   * The AI top-up to charge on the checkout, in whole dollars
   * (`CheckoutInput.tokenAmountUsd`). Checkout flow only — an existing
   * subscription tops up from the billing page instead. `null` sends none,
   * which the backend accepts only when it is configured not to require one.
   */
  tokenAmountUsd?: number | null;
  /**
   * Whether that top-up repeats once the subscription runs
   * (`CheckoutInput.autoTopUpEnabled`). Sent only beside an amount above 0:
   * without one there is nothing for the switch to charge, and the backend
   * refuses the pair (`AUTO_TOP_UP_WITHOUT_TOKEN_PURCHASE`).
   */
  autoTopUpEnabled?: boolean;
  /**
   * The top-up's own check (`AiTopUp.validate`): reveals the problem under the
   * fields and returns it, or `null` when the amount can go. Checkout flow only.
   */
  validateTopUp?: () => string | null;
  /**
   * The buyer's country (`CheckoutInput.billingCountry`). Read only under the
   * `billing-country-step` flag, and required there. With the flag off nothing
   * is sent.
   */
  billingCountry?: IsoCountryCode | null;
  /**
   * Pressed with no country: the field beside the button says so and takes the
   * focus (`PlanCheckout.promptBillingCountry`). The button is not disabled for
   * it: a grey button gives no reason, and a buyer who closed the country list
   * empty had no way to learn it was the one thing missing.
   */
  onCountryMissing?: () => void;
}

interface SubscriptionSubmitButtonProps {
  /** TRIAL / TRIAL_EXPIRED / CANCELED → create a new subscription via Stripe Checkout. */
  needsCheckout: boolean;
  /** ADD/CANCEL diff for the update flow. */
  packageUpdates: PackageUpdateInput[];
  /** Desired end-state for the checkout flow. */
  checkoutProducts: ProductCheckoutInput[];
  /** True when a Custom Amount has an empty/invalid quantity. */
  hasInvalidCustom: boolean;
  /** Checkout flow only: the top-up and the country that ride on `CheckoutInput`. */
  checkout?: CheckoutDetails;
  /**
   * The update landed. Only the update flow can call this — the checkout flow
   * leaves for Stripe and never comes back to this component.
   */
  onUpdated?: () => void;
  /** Extra classes for the button (e.g. `w-full` for the mobile action bar). */
  className?: string;
  /**
   * The paywall's label unless given. The billing page's plan change passes its own: there nothing is paid on
   * the click (a downgrade is only scheduled, an upgrade invoices afterwards), so "Proceed to Payment" would
   * promise a charge that does not happen.
   */
  label?: string;
}

/**
 * One label — "Proceed to Payment" — over two different actions, per product
 * decision: the page is the paywall and its CTA reads the same everywhere.
 *
 * The ACTION still splits on the subscription state:
 * - no active paid subscription → `createCheckoutSession`, which redirects to
 *   Stripe. No diff gating: there is nothing to compare against. The AI top-up
 *   and its switch ride along on the same input and land on the same invoice.
 *   Disabled only while there is nothing to buy yet — the picker has not
 *   reported (catalog still loading), or the catalog has no device product —
 *   because a button that looks live and does nothing on click is a dead end
 *   with no spinner, toast or redirect to say so; while `billing-country-step`
 *   has not answered; and while the `billing-activation` flag is off: the form
 *   stays readable, the purchase is paused. A missing billing country does not
 *   disable it: the press says so at the field (`onCountryMissing`).
 * - active paid subscription → `updateSubscription`, a mutation that applies the
 *   plan change in place and does NOT redirect to a payment page (an upgrade may
 *   raise an invoice afterwards). Disabled when the selection equals the current
 *   plan, validated on click.
 *
 * A bad amount — a device count under the floor, a top-up under its minimum —
 * never disables the button. It is pressed, and the press says what is wrong:
 * in the form, next to the field, and in a toast for a form scrolled out of
 * view. A locked button would leave the user to guess which of the two cards
 * is refusing.
 */
export function SubscriptionSubmitButton({
  needsCheckout,
  packageUpdates,
  checkoutProducts,
  hasInvalidCustom,
  checkout = {},
  onUpdated,
  className,
  label = SUBMIT_LABEL,
}: SubscriptionSubmitButtonProps) {
  const {
    tokenAmountUsd = null,
    autoTopUpEnabled = false,
    validateTopUp,
    billingCountry = null,
    onCountryMissing,
  } = checkout;
  const updateSubscription = useUpdateSubscription();
  const createCheckout = useCreateCheckoutSession();
  const { toast } = useToast();

  const isPending = updateSubscription.isPending || createCheckout.isPending;
  const activationEnabled = useFeatureFlag('billing-activation');
  // Unanswered, it can be neither required nor left out: the button waits.
  const countryStep = useFeatureFlagGate('billing-country-step');
  const country = countryStep === 'on' ? billingCountry : null;
  const countryMissing = countryStep === 'on' && country == null;

  const rejectInvalidAmount = () => {
    toast({
      title: 'Invalid amount',
      description: 'Enter a valid number for the custom package.',
      variant: 'destructive',
    });
  };

  if (needsCheckout) {
    const handleCheckout = () => {
      // Checkout has no diff to gate on, but an out-of-range quantity is still
      // one: it would be sent as a plan nobody can be billed for. The same
      // goes for a top-up with no figure behind it.
      if (hasInvalidCustom) {
        rejectInvalidAmount();
        return;
      }
      if (countryStep === 'loading') return;
      if (countryMissing) {
        onCountryMissing?.();
        return;
      }
      const topUpProblem = validateTopUp?.() ?? null;
      if (topUpProblem != null) {
        toast({ title: 'Check the AI top-up', description: topUpProblem, variant: 'destructive' });
        return;
      }
      const amountUsd = tokenAmountUsd != null && tokenAmountUsd > 0 ? tokenAmountUsd : undefined;
      createCheckout.mutate({
        products: checkoutProducts,
        tokenAmountUsd: amountUsd,
        autoTopUpEnabled: amountUsd != null ? autoTopUpEnabled : undefined,
        billingCountry: country ?? undefined,
      });
    };

    return (
      <Button
        variant="accent"
        className={className}
        onClick={handleCheckout}
        loading={isPending}
        disabled={isPending || checkoutProducts.length === 0 || !activationEnabled || countryStep === 'loading'}
      >
        {label}
      </Button>
    );
  }

  const handleUpdate = () => {
    if (hasInvalidCustom) {
      rejectInvalidAmount();
      return;
    }
    if (!packageUpdates.length) return;
    updateSubscription.mutate({ packageUpdates }, { onSuccess: onUpdated });
  };

  return (
    <Button
      variant="accent"
      className={className}
      onClick={handleUpdate}
      loading={isPending}
      disabled={isPending || packageUpdates.length === 0}
    >
      {label}
    </Button>
  );
}
