import { describe, expect, it } from 'vitest';
import {
  ACK_LASTS_MINUTES,
  ackLastsOptions,
  ackLastsValue,
  formatAckLasts,
  parseAckLastsValue,
  sectionsLine,
  ticketFromLine,
} from './incident-settings-labels';

describe('formatAckLasts', () => {
  it.each([
    [30, '30 min'],
    [60, '1 h'],
    [90, '1 h 30 min'],
    [480, '8 h'],
    [1440, '1 day'],
    [10080, '7 days'],
    [null, 'No limit'],
  ])('%s minutes reads %s', (minutes, label) => {
    expect(formatAckLasts(minutes)).toBe(label);
  });
});

describe('the duration select', () => {
  it('round-trips every offered duration through its value', () => {
    for (const minutes of ACK_LASTS_MINUTES) {
      expect(parseAckLastsValue(ackLastsValue(minutes))).toBe(minutes);
    }
  });

  it('offers the usual durations when the stored one is among them', () => {
    expect(ackLastsOptions(240)).toEqual([...ACK_LASTS_MINUTES]);
    expect(ackLastsOptions(null)).toEqual([...ACK_LASTS_MINUTES]);
  });

  it('adds a stored duration the select does not offer, in order, before No limit', () => {
    expect(ackLastsOptions(90)).toEqual([30, 60, 90, 120, 240, 480, 1440, 4320, 10080, null]);
  });
});

describe('ticketFromLine', () => {
  it('names the incidents from the chosen severity up', () => {
    expect(ticketFromLine('CRITICAL')).toBe('Critical incidents');
    expect(ticketFromLine('HIGH')).toBe('High and Critical incidents');
    expect(ticketFromLine('INFO')).toBe('every incident');
  });
});

describe('sectionsLine', () => {
  it.each([
    [{ responseTimes: false, tickets: false }, 'Acme uses the tenant defaults in every section.'],
    [{ responseTimes: true, tickets: true }, 'Acme uses its own values in every section.'],
    [
      { responseTimes: true, tickets: false },
      'Acme uses its own response times and the tenant defaults for ticket settings.',
    ],
    [
      { responseTimes: false, tickets: true },
      'Acme uses its own ticket settings and the tenant defaults for response times.',
    ],
  ])('%o reads "%s"', (own, line) => {
    expect(sectionsLine('Acme', own)).toBe(line);
  });
});
