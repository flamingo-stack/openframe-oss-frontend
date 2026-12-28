import type { DevicePlanMode } from './plan-selection';

export interface CheckoutSummaryInput {
  mode: DevicePlanMode;
  /** Every device the workspace manages; `null` while billing has not counted them. */
  fleetSize: number | null;
  /** Devices the prepaid year includes. */
  includedDevices: number;
  /** The smallest count a pay-as-you-go month bills. */
  minDevices: number;
  /** $ per device per month, by plan; `null` when the catalog does not sell it. */
  monthlyRate: number | null;
  annualRate: number | null;
  /** AI credit bought with the plan, in USD; 0 for none. */
  creditUsd: number;
}

export interface CheckoutSummary {
  /** Charged by the checkout: the prepaid year and the AI credit. The pay button names the same figure. */
  todayUsd: number;
  /** The devices' part of it: 0 on pay as you go, which bills them a month later. */
  devicesTodayUsd: number;
  /** The next monthly bill, as far as today's fleet tells it. */
  nextBillUsd: number;
  /** `about`: today's fleet at the rate. `from`: the least it can be, when the fleet is within what is covered. */
  nextBillKind: 'from' | 'about';
  /** Devices a prepaid year leaves out, billed monthly; 0 on pay as you go. */
  extraDevices: number;
}

/**
 * What a checkout costs today and what the next bill comes to. The one place the paywall's amounts are worked out,
 * so the summary and the pay button cannot disagree.
 *
 * Pay as you go bills the managed devices each month, never fewer than the minimum. A prepaid year covers the
 * devices it includes; the ones beyond them are billed monthly at the pay-as-you-go rate.
 */
export function checkoutSummary({
  mode,
  fleetSize,
  includedDevices,
  minDevices,
  monthlyRate,
  annualRate,
  creditUsd,
}: CheckoutSummaryInput): CheckoutSummary {
  const fleet = fleetSize ?? 0;
  const covered = mode === 'ANNUAL' ? includedDevices : minDevices;
  const devicesTodayUsd = mode === 'ANNUAL' ? includedDevices * (annualRate ?? 0) * 12 : 0;
  const extraDevices = mode === 'ANNUAL' ? Math.max(0, fleet - covered) : 0;
  const nextBillDevices = mode === 'ANNUAL' ? extraDevices : Math.max(fleet, covered);

  return {
    todayUsd: devicesTodayUsd + creditUsd,
    devicesTodayUsd,
    nextBillUsd: nextBillDevices * (monthlyRate ?? 0),
    nextBillKind: fleet > covered ? 'about' : 'from',
    extraDevices,
  };
}
