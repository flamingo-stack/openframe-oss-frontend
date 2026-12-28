import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserCountry, countryFromTimeZone } from './country-from-time-zone';
import { isIsoCountryCode } from './iso-countries';

describe('countryFromTimeZone', () => {
  it.each([
    ['America/New_York', 'US'],
    ['America/Indiana/Indianapolis', 'US'],
    ['Europe/London', 'GB'],
    ['Europe/Kyiv', 'UA'],
    ['Asia/Kolkata', 'IN'],
    ['Australia/Sydney', 'AU'],
  ])('%s is in %s', (zone, country) => {
    expect(countryFromTimeZone(zone)).toBe(country);
  });

  it.each([
    ['Asia/Calcutta', 'IN'],
    ['Europe/Kiev', 'UA'],
    ['America/Buenos_Aires', 'AR'],
  ])('reads the older name %s that browsers still report', (zone, country) => {
    expect(countryFromTimeZone(zone)).toBe(country);
  });

  it.each(['UTC', 'Etc/GMT+3', 'Mars/Olympus_Mons', '', undefined])('says nothing for %s', zone => {
    expect(countryFromTimeZone(zone)).toBeNull();
  });

  it('answers only with codes the checkout accepts', () => {
    const countries = ['Europe/Berlin', 'Asia/Tokyo', 'Africa/Lagos', 'America/Sao_Paulo', 'Pacific/Auckland'].map(
      zone => countryFromTimeZone(zone),
    );
    expect(countries.every(country => country != null && isIsoCountryCode(country))).toBe(true);
  });
});

describe('browserCountry', () => {
  afterEach(() => vi.restoreAllMocks());

  const zone = (timeZone: string) =>
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      ...new Intl.DateTimeFormat().resolvedOptions(),
      timeZone,
    });

  it("is the country of the browser's time zone", () => {
    zone('Europe/Paris');
    expect(browserCountry()).toBe('FR');
  });

  it('is null when the time zone names no country', () => {
    zone('UTC');
    expect(browserCountry()).toBeNull();
  });
});
