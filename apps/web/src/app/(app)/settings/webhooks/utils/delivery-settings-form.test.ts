import { describe, expect, it, vi } from 'vitest';

vi.mock('react-relay', () => ({ graphql: () => ({}), readInlineData: (_fragment: unknown, ref: unknown) => ref }));

import {
  DELIVERY_FIELDS,
  type DeliverySettings,
  type DeliveryValueName,
  type DeliveryValues,
  knownDefault,
} from './delivery-settings-fields';
import { deliveryFormSchema, deliveryFormValues, toDeliveryOverrides } from './delivery-settings-form';
import { formatSeconds } from './format-seconds';

const values = (...numbers: (number | null)[]): DeliveryValues => ({
  rateLimitPerSecond: numbers[0],
  maxConcurrent: numbers[1],
  maxConcurrentPerEndpoint: numbers[2],
  timeoutSeconds: numbers[3],
  initialDelaySeconds: numbers[4],
  multiplier: numbers[5],
  maxDelaySeconds: numbers[6],
  maxAttempts: numbers[7],
  deadlineSeconds: numbers[8],
  breakerThreshold: numbers[9],
  autoDisableAfterSeconds: numbers[10],
});
const NONE = values(...Array.from({ length: 11 }, () => null));
const DEFAULTS = values(20, 10, 5, 10, 60, 3, 43_200, 12, 259_200, 5, 432_000);

const settings = (overrides: Partial<DeliveryValues> = {}): DeliverySettings => ({
  enabled: true,
  overrides: { ...NONE, ...overrides },
  effective: { ...DEFAULTS, ...overrides } as DeliveryValues,
  minimum: values(1, 1, 1, 1, 10, 1.5, 60, 1, 3_600, 1, 86_400),
  maximum: values(100, 50, 50, 30, 3_600, 5, 86_400, 20, 604_800, 50, 1_209_600),
});

const field = (name: DeliveryValueName) => {
  const found = DELIVERY_FIELDS.find(candidate => candidate.name === name);
  if (!found) throw new Error(name);
  return found;
};

function typed(name: DeliveryValueName, text: string, from = settings()) {
  const form = deliveryFormValues(from);
  form.values[name] = text;
  const result = deliveryFormSchema(from).safeParse(form);
  return {
    saved: toDeliveryOverrides(form.values, from)[name],
    errors: result.error?.issues.map(issue => issue.message),
  };
}

describe('the delivery settings form', () => {
  it('covers every value once', () => {
    expect(DELIVERY_FIELDS.map(({ name }) => name).sort()).toEqual(Object.keys(NONE).sort());
  });

  it('is empty, and saves no override, while the workspace set nothing', () => {
    const form = deliveryFormValues(settings());
    expect(new Set(Object.values(form.values))).toEqual(new Set(['']));
    expect(toDeliveryOverrides(form.values, settings())).toEqual(NONE);
    expect(deliveryFormSchema(settings()).safeParse(form).success).toBe(true);
  });

  it("stores a period in seconds from the field's own unit", () => {
    expect(typed('deadlineSeconds', '48').saved).toBe(172_800);
    expect(typed('autoDisableAfterSeconds', '1.5').saved).toBe(129_600);
    expect(typed('autoDisableAfterSeconds', '1,5').saved).toBe(129_600);
  });

  it('clears an override back to the default', () => {
    expect(typed('maxAttempts', ' ', settings({ maxAttempts: 8 })).saved).toBeNull();
  });

  it('keeps a stored value the field shows rounded', () => {
    const from = settings({ deadlineSeconds: 5_000 });
    const form = deliveryFormValues(from);
    expect(form.values.deadlineSeconds).toBe('1.39');
    expect(toDeliveryOverrides(form.values, from).deadlineSeconds).toBe(5_000);
  });

  it('refuses a value outside its bounds, naming them', () => {
    expect(typed('rateLimitPerSecond', '101').errors).toEqual(['From 1 to 100']);
    expect(typed('deadlineSeconds', '0').errors).toEqual(['From 1 hour to 7 days']);
    expect(typed('multiplier', '1.4').errors).toEqual(['From × 1.5 to × 5']);
    expect(typed('maxDelaySeconds', '1440').errors).toBeUndefined();
  });

  it('refuses what is no number, and a fraction of a count', () => {
    expect(typed('maxAttempts', 'many').errors).toEqual(['Enter a number']);
    expect(typed('rateLimitPerSecond', '1,000').errors).toEqual(['Enter a number']);
    expect(typed('deadlineSeconds', '1,000').errors).toEqual(['Enter a number']);
    expect(typed('maxAttempts', '2.5').errors).toEqual(['Enter a whole number']);
    expect(typed('multiplier', '2.5').errors).toBeUndefined();
  });

  it("holds the limit per webhook to the workspace's own, set or default", () => {
    expect(typed('maxConcurrentPerEndpoint', '11').errors).toEqual(['Not more than Requests at once (10)']);
    expect(typed('maxConcurrentPerEndpoint', '11', settings({ maxConcurrent: 20 })).errors).toBeUndefined();
  });
});

describe('knownDefault', () => {
  it('is what runs while nothing is overridden, and unknown after', () => {
    expect(knownDefault(field('maxAttempts'), settings())).toBe(12);
    expect(knownDefault(field('maxAttempts'), settings({ maxAttempts: 8 }))).toBeNull();
  });

  it('is unknown for the limit per webhook once the workspace limit is its own: what runs may be cut to it', () => {
    expect(knownDefault(field('maxConcurrentPerEndpoint'), settings({ maxConcurrent: 3 }))).toBeNull();
  });
});

describe('formatSeconds', () => {
  it.each([
    [1, '1 second'],
    [90, '1 minute 30 seconds'],
    [43_200, '12 hours'],
    [259_200, '3 days'],
    [90_061, '1 day 1 hour'],
    [0, '0 seconds'],
  ])('%i is %s', (seconds, text) => {
    expect(formatSeconds(seconds)).toBe(text);
  });
});
