'use client';

import { useMemo, useState } from 'react';
import { graphql, useFragment } from 'react-relay';
import type {
  useDevicePlanSelection_product$data,
  useDevicePlanSelection_product$key,
} from '@/__generated__/useDevicePlanSelection_product.graphql';
import type {
  useDevicePlanSelection_subscriptionProduct$data,
  useDevicePlanSelection_subscriptionProduct$key,
} from '@/__generated__/useDevicePlanSelection_subscriptionProduct.graphql';
import { BillingPeriod } from '@/generated/schema-enums';
import { activePackage } from '../shared/active-package';
import {
  buildCheckoutProduct,
  CUSTOM_OPTION_ID,
  type DevicePlanMode,
  diffPackageUpdates,
  PAYG_OPTION_ID,
  type ProductSelectionState,
  type ProductUpdates,
} from './plan-selection';

/**
 * What pricing the two panels needs of the catalog product: the rate per
 * period (read from the entry band — see `DevicePlanCatalog`), the floor each
 * period sells from, and the granularity of a count. The diff and checkout
 * helpers read their own fields through the spread.
 */
const useDevicePlanSelectionProductFragment = graphql`
  fragment useDevicePlanSelection_product on Product {
    unitSize
    packageOptions {
      id
      billingPeriod
      priceTiers {
        from
        unitPrice
      }
    }
    payAsYouGoOption {
      id
      price
      priceTiers {
        from
      }
    }
    ...planSelection_product
  }
`;

/** The package in force: what the picker opens on, and what the diff it reports is made against. */
const useDevicePlanSelectionSubscriptionProductFragment = graphql`
  fragment useDevicePlanSelection_subscriptionProduct on SubscriptionProductDetail {
    ...activePackage_subscriptionProduct
  }
`;

type CatalogProduct = useDevicePlanSelection_product$data;
type CatalogPackageOption = CatalogProduct['packageOptions'][number];
type CatalogPaygOption = NonNullable<CatalogProduct['payAsYouGoOption']>;
type SubscriptionProduct = useDevicePlanSelection_subscriptionProduct$data;

/**
 * The smallest fleet a paid plan covers.
 *
 * A product rule, not a catalog one: `priceTiers` start at a single device, so
 * nothing in the billing plan states this floor and deriving it from the tiers
 * yields 1. It lives here as the one place that defines it, and both periods
 * read it — the monthly panel announces it ("Minimum N devices"), the annual
 * stepper refuses to go under it.
 *
 * If the backend ever exposes a per-plan minimum, replace this with that field
 * rather than adding a second floor beside it.
 */
const MINIMUM_MANAGED_DEVICES = 10;

/**
 * Devices are priced by BILLING PERIOD ONLY — one rate per device per month for
 * pay as you go, another for the annual commitment. Quantity does not move the
 * rate, by product decision, so nothing here reads a price tier for a quantity.
 *
 * That is what makes `discountPercent` honest at any fleet size: it compares the
 * two rates the user is actually choosing between, and the comparison holds for
 * 10 devices and for 10,000. A tiered catalog would break that — the announced
 * percentage would only be true at the band it was measured in.
 *
 * `priceTiers` is still where the catalog puts a rate, so the entry band is read
 * as THE rate for the period. A catalog that ever ships more than one band for
 * devices would be silently priced at its first one; that is a backend contract
 * change, and this comment is the note to come back here when it happens.
 */
interface DevicePlanCatalog {
  paygOption: CatalogPaygOption | null;
  annualOption: CatalogPackageOption | null;
  /** $ per device per month, billed monthly by usage. */
  paygUnitPrice: number | null;
  /** $ per device per month on the annual commitment, billed once a year. */
  annualUnitPrice: number | null;
  /** How much cheaper the annual rate is than the monthly one, in whole percent (0 when it isn't). */
  discountPercent: number;
  /** Smallest device count pay-as-you-go sells. */
  minDevices: number;
  /** Smallest device count the annual commitment sells; the stepper's floor. */
  minAnnualDevices: number;
}

interface DevicePlanState {
  mode: DevicePlanMode;
  /** Devices to prepay for in `ANNUAL`; carried across mode switches. */
  quantity: number;
}

/** What the user has chosen themselves; `null` follows the opening plan, so data landing later never undoes a choice. */
interface DevicePlanChoice {
  mode: DevicePlanMode | null;
  quantity: number | null;
}

interface UseDevicePlanSelectionArgs {
  /** `null` while the catalog is still loading — the card renders its own frame meanwhile. */
  productRef: useDevicePlanSelection_product$key | null;
  subscriptionProductRef: useDevicePlanSelection_subscriptionProduct$key | null;
  /**
   * Every device the workspace manages. The paywall passes it, so the prepaid year opens on the whole fleet; left
   * out, it opens on the committed count or the floor.
   */
  fleetSize?: number | null;
}

export type DevicePlanSelection = ReturnType<typeof useDevicePlanSelection>;

function buildDevicePlanCatalog(product: CatalogProduct | null): DevicePlanCatalog {
  const paygOption = product?.payAsYouGoOption ?? null;
  const annualOption = product?.packageOptions.find(opt => opt.billingPeriod === BillingPeriod.YEARLY) ?? null;
  const annualTiers = annualOption?.priceTiers ?? [];
  // The period's rate, not a band to look a quantity up in — see the interface.
  const annualUnitPrice = annualTiers[0]?.unitPrice ?? null;
  const paygUnitPrice = paygOption?.price ?? null;
  const discountPercent =
    paygUnitPrice != null && paygUnitPrice > 0 && annualUnitPrice != null
      ? Math.max(0, Math.round((1 - annualUnitPrice / paygUnitPrice) * 100))
      : 0;
  // The plan's floor, or a period's own first priced band when the catalog sells
  // from higher up — a yearly catalog starting at 100 devices must not raise what
  // metered monthly billing charges for a 12-device fleet, so the two are read
  // separately rather than shared. `from` is a GraphQL Long: a string or a
  // number depending on its size.
  const minDevices = Math.max(MINIMUM_MANAGED_DEVICES, Number(paygOption?.priceTiers?.[0]?.from ?? 1));
  const minAnnualDevices = Math.max(MINIMUM_MANAGED_DEVICES, Number(annualTiers[0]?.from ?? 1));

  return { paygOption, annualOption, paygUnitPrice, annualUnitPrice, discountPercent, minDevices, minAnnualDevices };
}

function buildInitialDevicePlan(
  /** `null` while it is read: the form then draws the plan most workspaces open on. */
  catalog: DevicePlanCatalog | null,
  subscriptionProduct: SubscriptionProduct | null,
  fleetSize: number,
): DevicePlanState {
  if (catalog == null) return { mode: 'PAYG', quantity: MINIMUM_MANAGED_DEVICES };

  const committedQuantity = subscriptionProduct ? (activePackage(subscriptionProduct)?.quantity ?? null) : null;
  // A committed package IS the prepaid plan, so land on the tab that can show
  // it; everything else (trial, pay-as-you-go, no plan) starts on monthly.
  const mode: DevicePlanMode =
    committedQuantity != null && catalog.annualOption ? 'ANNUAL' : catalog.paygOption ? 'PAYG' : 'ANNUAL';

  return {
    mode,
    quantity: Math.max(committedQuantity ?? 0, catalog.minAnnualDevices, fleetSize),
  };
}

export function useDevicePlanSelection({
  productRef,
  subscriptionProductRef,
  fleetSize = null,
}: UseDevicePlanSelectionArgs) {
  const product = useFragment(useDevicePlanSelectionProductFragment, productRef) ?? null;
  const subscriptionProduct =
    useFragment(useDevicePlanSelectionSubscriptionProductFragment, subscriptionProductRef) ?? null;
  const catalog = useMemo(() => buildDevicePlanCatalog(product), [product]);

  const unitSize = Number(product?.unitSize ?? 1) || 1;
  const wholeUnits = (devices: number) => Math.ceil(devices / unitSize) * unitSize;

  const [choice, setChoice] = useState<DevicePlanChoice>({ mode: null, quantity: null });
  const opening = buildInitialDevicePlan(product && catalog, subscriptionProduct, wholeUnits(fleetSize ?? 0));
  const offered = choice.mode === 'ANNUAL' ? catalog.annualOption != null : catalog.paygOption != null;
  const mode = choice.mode != null && offered ? choice.mode : opening.mode;
  const quantity = choice.quantity ?? opening.quantity;

  const selection = useMemo<ProductSelectionState>(
    () =>
      mode === 'PAYG'
        ? {
            payAsYouGoEnabled: true,
            billingPeriod: BillingPeriod.MONTHLY,
            selectedPackageId: PAYG_OPTION_ID,
            customQuantity: null,
          }
        : {
            payAsYouGoEnabled: false,
            billingPeriod: BillingPeriod.YEARLY,
            selectedPackageId: CUSTOM_OPTION_ID,
            customQuantity: quantity,
          },
    [mode, quantity],
  );

  // Both rates are per device per month; a prepaid year is × 12. One rate for the
  // whole fleet — quantity buys more devices, never a cheaper device.
  const annualTotal = catalog.annualUnitPrice != null ? quantity * catalog.annualUnitPrice * 12 : null;

  const quantityTooSmall = quantity < catalog.minAnnualDevices;
  const quantityNotDivisible = quantity % unitSize !== 0;
  const valid = mode === 'PAYG' || (quantity > 0 && !quantityTooSmall && !quantityNotDivisible);

  // `null` while there is no catalog: nothing to submit yet. Stable while the selection is: the picker reports it to
  // its parent from an effect, and a fresh object on every render would loop.
  const updates = useMemo<ProductUpdates | null>(
    () =>
      product && {
        mode,
        packageUpdates: valid ? diffPackageUpdates(product, selection, subscriptionProduct) : [],
        checkout: buildCheckoutProduct(product, selection),
        valid,
      },
    [product, subscriptionProduct, selection, mode, valid],
  );

  const setMode = (next: DevicePlanMode) => setChoice(prev => ({ ...prev, mode: next }));

  const setQuantity = (next: number) => setChoice(prev => ({ ...prev, quantity: next }));

  /**
   * Snap a typed quantity back into range. Called on blur rather than on every
   * keystroke: rewriting the field mid-typing would fight the user (clearing it
   * to type a new number would instantly become "10"), but leaving the field on
   * a value that cannot be bought is not a state to walk away from either.
   */
  const commitQuantity = () =>
    setChoice(prev =>
      prev.quantity == null
        ? prev
        : { ...prev, quantity: Math.max(catalog.minAnnualDevices, wholeUnits(prev.quantity)) },
    );

  return {
    catalog,
    mode,
    quantity,
    unitSize,
    annualTotal,
    quantityTooSmall,
    quantityNotDivisible,
    updates,
    setMode,
    setQuantity,
    commitQuantity,
  };
}
