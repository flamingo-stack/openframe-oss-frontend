'use client';

import { addMonths } from 'date-fns';
import { useState } from 'react';
import { graphql, useFragment } from 'react-relay';
import type { usePlanCheckout_query$key } from '@/__generated__/usePlanCheckout_query.graphql';
import { OpenframeProduct } from '@/generated/schema-enums';
import { browserCountry } from '@/lib/country-from-time-zone';
import { formatWholeCurrency } from '@/lib/format-currency';
import type { IsoCountryCode } from '@/lib/iso-countries';
import { FALLBACK_MIN_TOP_UP_USD } from '../ai-balance/auto-top-up-status';
import { type AiTopUp, CUSTOM_TOP_UP, NO_TOP_UP, useAiTopUp } from '../ai-balance/use-ai-top-up';
import { freeTokensForPlan } from '../shared/ai-free-tokens';
import { aiTokenPrice } from '../shared/ai-token-price';
import { type CheckoutSummary, checkoutSummary } from './checkout-summary';
import type { ProductCheckoutInput } from './use-create-checkout-session';
import { type DevicePlanSelection, useDevicePlanSelection } from './use-device-plan-selection';

/**
 * The AI credit offered with a plan. Where one is needed to activate, the smallest is picked; where it is optional,
 * "None" comes first and is picked. The billing page's top-up keeps its own amounts (`TOP_UP_PRESETS_USD`).
 */
const REQUIRED_CREDIT_PRESETS_USD: readonly number[] = [10, 20, 50];
const OPTIONAL_CREDIT_PRESETS_USD: readonly number[] = [10, 20];

const CUSTOM_CREDIT_PROBLEM = `Enter ${formatWholeCurrency(FALLBACK_MIN_TOP_UP_USD)} or more to continue.`;

/**
 * What the form reads. Of the catalog: which products are for sale, the device rates (through
 * `useDevicePlanSelection`) and AI's rate, which says what $20 buys (through `aiTokenPrice`). Of the subscription: the
 * package in force and the fleet size.
 *
 * The fleet size comes from `subscription.usage`, NOT from a `devices()` query. That is app data: a locked workspace
 * has it refused with `SUBSCRIPTION_TRIAL_EXPIRED`, and because `devices` is non-null the refusal nulled the whole
 * payload and crashed the one screen a locked workspace has to be able to render. It is the online and the offline
 * devices together, as billing counts them; `devicesUsed` is the same sum, but reads 0 when no usage period covers
 * today, which is what a workspace whose trial has ended has.
 *
 * NOT aiTokensFree either: that is the grant for the period the tenant is in (5M on a trial), and this form previews
 * the plan they are about to buy. See `freeTokensForPlan` for what stands in until a prospective figure exists.
 */
const usePlanCheckoutFragment = graphql`
  fragment usePlanCheckout_query on Query {
    billingPlan {
      id
      products {
        id
        name
        ...aiTokenPrice_product
        ...useDevicePlanSelection_product
      }
    }
    subscription {
      id
      activationTokenPurchaseRequired
      products {
        name
        ...useDevicePlanSelection_subscriptionProduct
      }
      usage {
        activeDevices
        inactiveDevices
        purchasedTokensRemaining
        purchasedTokensRemainingUsd
      }
    }
  }
`;

/** The paywall's AI credit, as the user is choosing it. */
export interface PlanCredit {
  topUp: AiTopUp;
  /** Nothing has to be bought to activate: a prepaid year, or a workspace the backend waives the purchase for. */
  optional: boolean;
  /**
   * The amount as typed or picked, 0 for none. Unlike `AiTopUp.amountUsd` it is there under the minimum too, so the
   * total follows the field while the user types; the button still refuses it.
   */
  usd: number;
  /** What that buys; `null` without a rate or an amount. */
  tokens: number | null;
}

export interface PlanCheckout {
  /** The catalog is on its way; every slot draws its own pending state. */
  loading: boolean;
  /** The device plan: the catalog's rates, what is picked and how to change it. */
  plan: DevicePlanSelection;
  /** Every device the workspace manages, online or not; `null` until billing has counted them. */
  fleetSize: number | null;
  /** What it costs today and next; `null` while the catalog is on its way. */
  summary: CheckoutSummary | null;
  /**
   * A month from today: when a pay-as-you-go month started by this checkout is first invoiced. Read once per form,
   * so the date the user read is the date they are shown.
   */
  firstBillingDate: Date;
  /** The AI product is for sale here. True while loading: every plan so far has had it. */
  showAi: boolean;
  /** Free AI tokens a month on the plan picked. */
  freeTokens: number;
  credit: PlanCredit;
  /**
   * The purchased tokens the workspace still holds, set only when the backend waives the activation purchase
   * (`activationTokenPurchaseRequired: false`) and some are left. A waiver with nothing left (the requirement or the
   * token bank is off) has no balance to state.
   */
  purchasedBalance: { tokens: number; usd: number } | null;
  /**
   * Keep the credit topped up once the subscription is running. A switch and nothing else: what it charges is the
   * credit above, and it fires at a fifth of that, set by the backend when the checkout completes.
   */
  autoTopUp: boolean;
  setAutoTopUp: (enabled: boolean) => void;
  /** Whether the switch can be offered: there is a credit for it to repeat. */
  canAutoTopUp: boolean;
  /**
   * The buyer's country (`CheckoutInput.billingCountry`), asked before Checkout: it decides whether Stripe requires a
   * tax ID and starts the address there. It starts on the browser's country (`browserCountry`) for the buyer to
   * confirm or change; `null` when that says nothing, and then the checkout waits for one.
   */
  billingCountry: IsoCountryCode | null;
  setBillingCountry: (country: IsoCountryCode) => void;
  /**
   * How many times the button was pressed with no country: 0 until the first, then the field says what it is waiting
   * for and takes the focus, again on every press after.
   */
  billingCountryPrompt: number;
  promptBillingCountry: () => void;
  /** The whole target plan, for a checkout. */
  checkoutProducts: ProductCheckoutInput[];
  /** The prepaid year holds a quantity nobody can be billed for. */
  hasInvalidQuantity: boolean;
  /** The AI credit to charge on the checkout; `null` for none. */
  tokenAmountUsd: number | null;
}

/**
 * The plan as a form, without a frame around it.
 *
 * Two surfaces fill it in, the lock screen (`SubscriptionSettingsView`) and the billing page's Activate Subscription
 * modal, and they buy the same thing with the same button: the device plan, the AI product, the AI credit and whether
 * it repeats, on one Stripe Checkout. `PlanCheckoutBody` draws it for both.
 *
 * `null` while the surface's query is on its way: every slot draws its own pending state.
 */
export function usePlanCheckout(query: usePlanCheckout_query$key | null): PlanCheckout {
  const data = useFragment(usePlanCheckoutFragment, query);
  const catalog = data?.billingPlan ?? null;
  const loading = catalog == null;
  const products = catalog?.products ?? [];
  const deviceProduct = products.find(p => p.name === OpenframeProduct.MANAGED_DEVICES) ?? null;
  const aiProduct = products.find(p => p.name === OpenframeProduct.AI_ASSISTANCE) ?? null;
  const showAi = loading || aiProduct != null;

  const subscription = data?.subscription;
  const usage = subscription?.usage;
  const fleetSize = usage ? usage.activeDevices + usage.inactiveDevices : null;

  const plan = useDevicePlanSelection({
    productRef: deviceProduct,
    subscriptionProductRef: subscription?.products.find(p => p.name === OpenframeProduct.MANAGED_DEVICES) ?? null,
    fleetSize,
  });
  const [firstBillingDate] = useState(() => addMonths(new Date(), 1));
  const prepaidYear = plan.mode === 'ANNUAL';

  // Required until the backend says otherwise. The flag answers for a monthly plan; a prepaid year never requires it.
  const purchaseRequired = subscription?.activationTokenPurchaseRequired ?? true;
  const creditOptional = prepaidYear || !purchaseRequired;
  // GraphQL `Long` arrives as a string or a number depending on its size.
  const purchasedTokens = Number(usage?.purchasedTokensRemaining ?? 0);

  // Two choices, not one: an amount picked because the monthly plan needs one is not a wish to buy it on the plan that
  // does not. Each is kept while the other plan is looked at.
  const tokenPrice = aiTokenPrice(aiProduct);
  const requiredTopUp = useAiTopUp({
    tokenPrice,
    initial: REQUIRED_CREDIT_PRESETS_USD[0],
    presets: REQUIRED_CREDIT_PRESETS_USD,
    customProblem: CUSTOM_CREDIT_PROBLEM,
  });
  const optionalTopUp = useAiTopUp({
    tokenPrice,
    initial: NO_TOP_UP,
    presets: OPTIONAL_CREDIT_PRESETS_USD,
    allowNone: true,
    customProblem: CUSTOM_CREDIT_PROBLEM,
  });
  const topUp = creditOptional ? optionalTopUp : requiredTopUp;
  const typedUsd = topUp.selection === CUSTOM_TOP_UP ? Number(topUp.customUsd) : (topUp.amountUsd ?? 0);
  // A catalog without the AI product has no balance to open, and the checkout must not carry an amount for it.
  const creditUsd = showAi ? typedUsd : 0;
  const [autoTopUp, setAutoTopUp] = useState(false);

  // Only a starting point: a buyer whose bank is elsewhere changes it, and Stripe's page can change it again.
  const [billingCountry, setBillingCountry] = useState<IsoCountryCode | null>(browserCountry);
  const [billingCountryPrompt, setBillingCountryPrompt] = useState(0);

  /**
   * Every non-device product. A checkout session describes the WHOLE target
   * plan rather than a diff, so leaving these out would activate a subscription
   * with the AI assistants switched off.
   *
   * AI states its meter OFF rather than leaving the flag out. It is sold in
   * advance — the token bank — and asking for the meter there is refused
   * ("Sold in advance, so pay-as-you-go cannot be enabled: [AI_ASSISTANCE]"),
   * which is what a trial hit when this sent `true`. An explicit `false` also
   * does not depend on how the backend reads an absent flag. Any other product
   * is entered bare and decides for itself.
   */
  const otherProducts: ProductCheckoutInput[] = products
    .filter(p => p.name !== OpenframeProduct.MANAGED_DEVICES)
    .map(p =>
      p.name === OpenframeProduct.AI_ASSISTANCE
        ? { productName: p.name, payAsYouGoEnabled: false }
        : { productName: p.name },
    );

  return {
    loading,
    plan,
    fleetSize,
    summary: loading
      ? null
      : checkoutSummary({
          mode: plan.mode,
          fleetSize,
          includedDevices: plan.quantity,
          minDevices: plan.catalog.minDevices,
          monthlyRate: plan.catalog.paygUnitPrice,
          annualRate: plan.catalog.annualUnitPrice,
          creditUsd,
        }),
    firstBillingDate,
    showAi,
    freeTokens: freeTokensForPlan(prepaidYear),
    credit: { topUp, optional: creditOptional, usd: creditUsd, tokens: topUp.tokensForUsd(creditUsd) },
    purchasedBalance:
      !purchaseRequired && purchasedTokens > 0
        ? { tokens: purchasedTokens, usd: usage?.purchasedTokensRemainingUsd ?? 0 }
        : null,
    autoTopUp,
    setAutoTopUp,
    canAutoTopUp: topUp.selection !== NO_TOP_UP,
    billingCountry,
    setBillingCountry,
    billingCountryPrompt,
    promptBillingCountry: () => setBillingCountryPrompt(count => count + 1),
    checkoutProducts: plan.updates ? [plan.updates.checkout, ...otherProducts] : [],
    hasInvalidQuantity: plan.updates != null && !plan.updates.valid,
    tokenAmountUsd: showAi && topUp.amountUsd ? topUp.amountUsd : null,
  };
}
