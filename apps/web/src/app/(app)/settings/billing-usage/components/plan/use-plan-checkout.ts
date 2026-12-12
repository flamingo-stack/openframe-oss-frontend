'use client';

import { addMonths } from 'date-fns';
import { useState } from 'react';
import { graphql, useFragment } from 'react-relay';
import type { usePlanCheckout_query$key } from '@/__generated__/usePlanCheckout_query.graphql';
import { OpenframeProduct } from '@/generated/schema-enums';
import { browserCountry } from '@/lib/country-from-time-zone';
import type { IsoCountryCode } from '@/lib/iso-countries';
import { type AiTopUp, NO_TOP_UP, TOP_UP_PRESETS_USD, useAiTopUp } from '../ai-balance/use-ai-top-up';
import { aiTokenPrice } from '../shared/ai-token-price';
import type { ProductUpdates, SelectionTotal } from './plan-selection';
import type { ProductCheckoutInput } from './use-create-checkout-session';
import type { PackageUpdateInput } from './use-update-subscription';

/**
 * The top-ups offered beside a prepaid year. The year is already a large charge
 * today, so the grid opens with "Don't top up" and stops at $50; pay-as-you-go
 * keeps the grid every other surface offers (`TOP_UP_PRESETS_USD`).
 */
const PREPAID_YEAR_TOP_UP_PRESETS_USD: readonly number[] = [20, 50];

/**
 * What the form itself reads. Of the catalog: which products are for sale, and
 * AI's rate, which prices the top-up amounts (what $20 buys) — read through
 * `aiTokenPrice`. Of the subscription: the fleet size. The device picker reads
 * its own fragment, through the cards.
 *
 * On the root type, because the form reads two roots and each surface's query
 * spreads it as one thing.
 *
 * The fleet size comes from `subscription.usage` — NOT from the `devices()`
 * query it used to be spread from. That is app data: a locked workspace has it
 * refused with `SUBSCRIPTION_TRIAL_EXPIRED`, and because `devices` is non-null
 * the refusal nulled the whole payload and crashed the one screen a locked
 * workspace has to be able to render. The same count, counted by billing,
 * carries no such risk.
 *
 * NOT aiTokensFree either: that is the grant for the period the tenant is in
 * (5M on a trial), and this form previews the plan they are about to buy. See
 * `freeTokensForPlan` for what stands in until a prospective figure exists.
 */
const usePlanCheckoutFragment = graphql`
  fragment usePlanCheckout_query on Query {
    billingPlan {
      id
      products {
        id
        name
        ...aiTokenPrice_product
      }
    }
    subscription {
      id
      activationTokenPurchaseRequired
      usage {
        activeDevices
        purchasedTokensRemaining
        purchasedTokensRemainingUsd
      }
    }
  }
`;

export interface PlanCheckout {
  /** The catalog is on its way; every slot draws its own pending state. */
  loading: boolean;
  /**
   * Both cards are drawn while loading: this plan has always had the two, and
   * opening on one column only to reflow into two is a worse wait than a card
   * that fills in. Once the catalog answers, it decides.
   */
  showDeviceCard: boolean;
  showAiCard: boolean;
  /**
   * The devices this workspace is currently running — billing's own count
   * (`usage.activeDevices`). One number for the whole form: the heading names
   * it, and the pay-as-you-go panel prices it.
   */
  deviceCount: number | null;
  /**
   * When a pay-as-you-go month started by this checkout is first invoiced: a
   * month from today, the period Stripe anchors on the day the checkout is paid.
   * Read once per form, so the date the user read is the date they are shown.
   */
  paygFirstBillingDate: Date;
  /** What the device card has picked; `null` until it reports. */
  deviceUpdates: ProductUpdates | null;
  setDeviceUpdates: (updates: ProductUpdates) => void;
  /** The first AI top-up as the user is choosing it. */
  topUp: AiTopUp;
  /**
   * The purchased tokens the workspace still holds, set only when the backend
   * waives the activation purchase (`activationTokenPurchaseRequired: false`)
   * and some are left: the top-up is optional then, and this is what the plan
   * runs on without one. A waiver with nothing left (the requirement or the
   * token bank is off) has no balance to state.
   */
  purchasedBalance: { tokens: number; usd: number } | null;
  /**
   * Keep the bank topped up once the subscription is running. A switch and
   * nothing else: what it charges is the top-up above, and the level it fires
   * at is a fifth of that — set by the backend when the checkout completes, so
   * an abandoned checkout leaves no arrangement behind.
   */
  autoTopUp: boolean;
  setAutoTopUp: (enabled: boolean) => void;
  /**
   * Whether the switch can be offered: there is a top-up for it to repeat. Off
   * on "Don't top up", where the card hides it — and the checkout never sends
   * it on beside no amount.
   */
  canAutoTopUp: boolean;
  /**
   * The buyer's country (`CheckoutInput.billingCountry`), asked before Checkout:
   * it decides whether Stripe requires a tax ID and starts the address there.
   * It starts on the browser's country (`browserCountry`), shown in the field
   * for the buyer to confirm or change; `null` when that says nothing, and then
   * the checkout waits for one.
   */
  billingCountry: IsoCountryCode | null;
  setBillingCountry: (country: IsoCountryCode) => void;
  /**
   * How many times the button was pressed with no country: 0 until the first,
   * then the field says what it is waiting for and takes the focus, again on
   * every press after.
   */
  billingCountryPrompt: number;
  promptBillingCountry: () => void;
  /** ADD/CANCEL diff, for an existing subscription. */
  packageUpdates: PackageUpdateInput[];
  /** The whole target plan, for a checkout. */
  checkoutProducts: ProductCheckoutInput[];
  /** The device card holds a quantity nobody can be billed for. */
  hasInvalidCustom: boolean;
  selectionTotal: SelectionTotal | null;
  /**
   * The top-up to charge on the checkout; `null` when the plan has no AI
   * product, or when "Don't top up" is chosen.
   */
  tokenAmountUsd: number | null;
}

/**
 * The plan as a form, without a frame around it.
 *
 * Two surfaces fill it in — the lock screen (`SubscriptionSettingsView`) and
 * the billing page's Activate Subscription modal — and they buy the same thing
 * with the same button: the device plan, the AI product, the first top-up and
 * whether it repeats, on one Stripe Checkout. So the choices and everything
 * derived from them live here, and each surface only decides where the total
 * and the button go.
 *
 * `null` while the surface's query is on its way: every slot draws its own
 * pending state.
 */
export function usePlanCheckout(query: usePlanCheckout_query$key | null): PlanCheckout {
  const data = useFragment(usePlanCheckoutFragment, query);
  const catalog = data?.billingPlan ?? null;
  const loading = catalog == null;
  const products = catalog?.products ?? [];

  const deviceProduct = products.find(p => p.name === OpenframeProduct.MANAGED_DEVICES) ?? null;
  const aiProduct = products.find(p => p.name === OpenframeProduct.AI_ASSISTANCE) ?? null;

  const showDeviceCard = loading || deviceProduct != null;
  const showAiCard = loading || aiProduct != null;

  const deviceCount = data?.subscription?.usage?.activeDevices ?? null;
  // Required until the backend says otherwise: the form opens as it always has.
  const purchaseRequired = data?.subscription?.activationTokenPurchaseRequired ?? true;
  const usage = data?.subscription?.usage;
  // GraphQL `Long` arrives as a string or a number depending on its size.
  const purchasedTokens = Number(usage?.purchasedTokensRemaining ?? 0);

  // Only the device card takes a plan selection. AI has no package to choose —
  // its card picks a balance (see `AiTokenBalanceCard`).
  const [deviceUpdates, setDeviceUpdates] = useState<ProductUpdates | null>(null);
  const [paygFirstBillingDate] = useState(() => addMonths(new Date(), 1));
  // Until the picker reports, it shows pay-as-you-go, and so does the grid.
  const prepaidYear = deviceUpdates?.mode === 'ANNUAL';

  /**
   * Held HERE rather than in the card that draws it: it is part of the same
   * form as the plan, and the form's one button is what sends it
   * (`CheckoutInput.tokenAmountUsd`). $50 is picked up front, as the mockup has
   * it — a checkout requires an amount, and a form that starts with nothing
   * chosen would refuse its own default. Both grids have it, so switching the
   * plan keeps it.
   *
   * Unless the backend waives the purchase (purchased tokens are left, or the
   * requirement is off): then "Don't top up" is on both grids and picked up
   * front, so nothing for tokens is due today unless an amount is chosen. The
   * flag answers for a monthly plan; a prepaid year never requires the purchase,
   * which is why its grid always has the tile.
   */
  const topUp = useAiTopUp({
    tokenPrice: aiTokenPrice(aiProduct),
    initial: purchaseRequired ? 50 : NO_TOP_UP,
    presets: prepaidYear ? PREPAID_YEAR_TOP_UP_PRESETS_USD : TOP_UP_PRESETS_USD,
    allowNone: prepaidYear || !purchaseRequired,
  });
  const [autoTopUp, setAutoTopUp] = useState(false);
  // Only a starting point: a buyer whose bank is elsewhere changes it, and Stripe's page can change it again.
  const [billingCountry, setBillingCountry] = useState<IsoCountryCode | null>(browserCountry);
  const [billingCountryPrompt, setBillingCountryPrompt] = useState(0);
  const topUpUsd = topUp.amountUsd != null && topUp.amountUsd > 0 ? topUp.amountUsd : null;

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
    showDeviceCard,
    showAiCard,
    deviceCount,
    paygFirstBillingDate,
    deviceUpdates,
    setDeviceUpdates,
    topUp,
    purchasedBalance:
      !purchaseRequired && purchasedTokens > 0
        ? { tokens: purchasedTokens, usd: usage?.purchasedTokensRemainingUsd ?? 0 }
        : null,
    autoTopUp,
    setAutoTopUp,
    canAutoTopUp: topUp.amountUsd !== 0,
    billingCountry,
    setBillingCountry,
    billingCountryPrompt,
    promptBillingCountry: () => setBillingCountryPrompt(count => count + 1),
    packageUpdates: deviceUpdates?.packageUpdates ?? [],
    checkoutProducts: deviceUpdates?.checkout ? [deviceUpdates.checkout, ...otherProducts] : [],
    hasInvalidCustom: deviceUpdates != null && !deviceUpdates.valid,
    selectionTotal: deviceUpdates?.total ?? null,
    // Only when the AI product is for sale here: a catalog without it has no
    // balance to open, and the checkout must not carry an amount for it.
    tokenAmountUsd: showAiCard ? topUpUsd : null,
  };
}
