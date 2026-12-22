import { describe, expect, it } from 'vitest';
import { mingoCustomizationViewOf } from './mingo-customization-views';

describe('mingoCustomizationViewOf', () => {
  it("shows the customer view for Fae's tab and Mingo's for its own", () => {
    expect(mingoCustomizationViewOf('fae')).toBe('customer');
    expect(mingoCustomizationViewOf('mingo')).toBe('mingo');
  });

  it("shows Mingo's for no tab, or for a tab the page does not have", () => {
    expect(mingoCustomizationViewOf(null)).toBe('mingo');
    expect(mingoCustomizationViewOf('guardrails')).toBe('mingo');
    expect(mingoCustomizationViewOf('customer')).toBe('mingo');
  });
});
