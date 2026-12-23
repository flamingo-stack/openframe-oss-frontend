import { describe, expect, it } from 'vitest';
import { formatShortCurrency } from '@/lib/format-currency';
import { type CheckoutSummaryInput, checkoutSummary } from './checkout-summary';

const summary = (input: Partial<CheckoutSummaryInput>) =>
  checkoutSummary({
    mode: 'PAYG',
    fleetSize: 3,
    includedDevices: 10,
    minDevices: 10,
    monthlyRate: 1,
    annualRate: 0.8,
    creditUsd: 0,
    ...input,
  });

describe('checkoutSummary on pay as you go', () => {
  it('charges the AI credit alone today and renews from the minimum for a small fleet', () => {
    expect(summary({ creditUsd: 10 })).toEqual({
      todayUsd: 10,
      devicesTodayUsd: 0,
      nextBillUsd: 10,
      nextBillKind: 'from',
      extraDevices: 0,
    });
  });

  it.each([
    [10, 10, 'from'],
    [11, 11, 'about'],
    [25, 25, 'about'],
    [null, 10, 'from'],
  ] as const)('renews for %s devices at $%s (%s)', (fleetSize, nextBillUsd, nextBillKind) => {
    expect(summary({ fleetSize })).toMatchObject({ nextBillUsd, nextBillKind });
  });
});

describe('checkoutSummary on a prepaid year', () => {
  it('charges the included devices for twelve months, and the credit on top', () => {
    expect(summary({ mode: 'ANNUAL' }).todayUsd).toBeCloseTo(96);
    expect(summary({ mode: 'ANNUAL', fleetSize: 25, includedDevices: 30 }).todayUsd).toBeCloseTo(288);
    expect(summary({ mode: 'ANNUAL', creditUsd: 20 }).todayUsd).toBeCloseTo(116);
  });

  it('owes nothing for devices each month while the year covers the fleet', () => {
    expect(summary({ mode: 'ANNUAL', fleetSize: 25, includedDevices: 25 })).toMatchObject({
      nextBillUsd: 0,
      nextBillKind: 'from',
      extraDevices: 0,
    });
  });

  it('bills the devices the year leaves out at the monthly rate', () => {
    expect(summary({ mode: 'ANNUAL', fleetSize: 25, includedDevices: 10 })).toMatchObject({
      nextBillUsd: 15,
      nextBillKind: 'about',
      extraDevices: 15,
    });
  });
});

describe('formatShortCurrency', () => {
  it('writes cents only when there are any, free of floating point', () => {
    expect(formatShortCurrency(10)).toBe('$10');
    expect(formatShortCurrency(0.8)).toBe('$0.80');
    expect(formatShortCurrency(23 * 0.8 * 12)).toBe('$220.80');
    expect(formatShortCurrency(25 * 0.8 * 12)).toBe('$240');
    expect(formatShortCurrency(1234)).toBe('$1,234');
  });
});
