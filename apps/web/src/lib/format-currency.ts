/** Prices are USD, so they read the US way on every locale. */
export function formatCurrency(value: number): string {
  return value.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Whole-dollar amounts, the way the top-up tiles state them: 20 → "$20". */
export function formatWholeCurrency(value: number): string {
  return value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
}

/** A price as people say it, cents only when it has them: 10 → "$10", 0.8 → "$0.80", 220.8 → "$220.80". */
export function formatShortCurrency(value: number): string {
  // To the cent first: 23 × $0.80 × 12 is 220.79999999999998 in floating point.
  const cents = Math.round(value * 100);
  return cents % 100 === 0 ? formatWholeCurrency(cents / 100) : formatCurrency(cents / 100);
}
