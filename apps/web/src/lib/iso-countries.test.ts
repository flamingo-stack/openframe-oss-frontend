import { describe, expect, it } from 'vitest';
import { countryOptions, isIsoCountryCode } from './iso-countries';

describe('countryOptions', () => {
  it('lists the 249 ISO 3166-1 countries once each', () => {
    const codes = countryOptions().map(o => o.value);
    expect(codes).toHaveLength(249);
    expect(new Set(codes).size).toBe(249);
  });

  it('names each country and sorts by name', () => {
    const options = countryOptions();
    expect(options.find(o => o.value === 'GB')?.label).toBe('United Kingdom');
    expect(options.every(o => o.label !== o.value)).toBe(true);
    const labels = options.map(o => o.label);
    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b, 'en')));
  });

  it('leaves out dialling regions that are not countries, which the backend refuses', () => {
    expect(['AC', 'TA', 'XK', 'UK'].some(isIsoCountryCode)).toBe(false);
  });
});
