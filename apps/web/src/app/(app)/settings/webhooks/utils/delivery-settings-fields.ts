import { graphql, readInlineData } from 'react-relay';
import type { deliverySettingsFields_settings$key } from '@/__generated__/deliverySettingsFields_settings.graphql';
import type { deliverySettingsFields_values$key } from '@/__generated__/deliverySettingsFields_values.graphql';
import { formatSeconds } from './format-seconds';

/** The values a workspace may set, by the API's own names. */
export type DeliveryValueName =
  | 'rateLimitPerSecond'
  | 'maxConcurrent'
  | 'maxConcurrentPerEndpoint'
  | 'timeoutSeconds'
  | 'initialDelaySeconds'
  | 'multiplier'
  | 'maxDelaySeconds'
  | 'maxAttempts'
  | 'deadlineSeconds'
  | 'breakerThreshold'
  | 'autoDisableAfterSeconds';

export type DeliveryValues = Record<DeliveryValueName, number | null>;

export interface DeliverySettings {
  enabled: boolean;
  /** What deliveries run with. */
  effective: DeliveryValues;
  /** What the workspace set itself; `null` takes the default. */
  overrides: DeliveryValues;
  minimum: DeliveryValues;
  maximum: DeliveryValues;
}

const valuesFragment = graphql`
  fragment deliverySettingsFields_values on WebhookSettingsValues @inline {
    rateLimitPerSecond
    maxConcurrent
    maxConcurrentPerEndpoint
    timeoutSeconds
    initialDelaySeconds
    multiplier
    maxDelaySeconds
    maxAttempts
    deadlineSeconds
    breakerThreshold
    autoDisableAfterSeconds
  }
`;

/** Read by the page and answered by its save. */
export const deliverySettingsFragment = graphql`
  fragment deliverySettingsFields_settings on WebhookSettings @inline {
    enabled
    effective {
      ...deliverySettingsFields_values
    }
    overrides {
      ...deliverySettingsFields_values
    }
    minimum {
      ...deliverySettingsFields_values
    }
    maximum {
      ...deliverySettingsFields_values
    }
  }
`;

function toValues(ref: deliverySettingsFields_values$key): DeliveryValues {
  const values = readInlineData(valuesFragment, ref);
  return {
    rateLimitPerSecond: values.rateLimitPerSecond ?? null,
    maxConcurrent: values.maxConcurrent ?? null,
    maxConcurrentPerEndpoint: values.maxConcurrentPerEndpoint ?? null,
    timeoutSeconds: values.timeoutSeconds ?? null,
    initialDelaySeconds: values.initialDelaySeconds ?? null,
    multiplier: values.multiplier ?? null,
    maxDelaySeconds: values.maxDelaySeconds ?? null,
    maxAttempts: values.maxAttempts ?? null,
    deadlineSeconds: values.deadlineSeconds ?? null,
    breakerThreshold: values.breakerThreshold ?? null,
    autoDisableAfterSeconds: values.autoDisableAfterSeconds ?? null,
  };
}

export function toDeliverySettings(ref: deliverySettingsFields_settings$key): DeliverySettings {
  const settings = readInlineData(deliverySettingsFragment, ref);
  return {
    enabled: settings.enabled,
    effective: toValues(settings.effective),
    overrides: toValues(settings.overrides),
    minimum: toValues(settings.minimum),
    maximum: toValues(settings.maximum),
  };
}

/** How a value is typed: a whole count, a factor, or a period in one unit (`seconds`: the unit's length). */
type DeliveryUnit = { kind: 'count' } | { kind: 'factor' } | { kind: 'period'; seconds: number; noun: string };

export interface DeliveryField {
  name: DeliveryValueName;
  label: string;
  description: string;
  unit: DeliveryUnit;
}

const COUNT: DeliveryUnit = { kind: 'count' };
const SECONDS: DeliveryUnit = { kind: 'period', seconds: 1, noun: 'seconds' };

export const DELIVERY_SECTIONS: { title: string; description: string; fields: DeliveryField[] }[] = [
  {
    title: 'Limits',
    description: 'How much OpenFrame sends at once, over every webhook of this workspace.',
    fields: [
      {
        name: 'rateLimitPerSecond',
        label: 'Requests per second',
        description: 'To all webhooks together',
        unit: COUNT,
      },
      { name: 'maxConcurrent', label: 'Requests at once', description: 'To all webhooks together', unit: COUNT },
      {
        name: 'maxConcurrentPerEndpoint',
        label: 'Requests at once per webhook',
        description: 'Never more than Requests at once',
        unit: COUNT,
      },
      { name: 'timeoutSeconds', label: 'Answer timeout', description: 'How long one request waits', unit: SECONDS },
    ],
  },
  {
    title: 'Retries',
    description: 'What happens after a delivery fails.',
    fields: [
      { name: 'initialDelaySeconds', label: 'First retry after', description: 'The first wait', unit: SECONDS },
      {
        name: 'multiplier',
        label: 'Wait grows by',
        description: 'Each wait is this many times the one before',
        unit: { kind: 'factor' },
      },
      {
        name: 'maxDelaySeconds',
        label: 'Longest wait',
        description: 'Between two attempts',
        unit: { kind: 'period', seconds: 60, noun: 'minutes' },
      },
      { name: 'maxAttempts', label: 'Attempts', description: 'The first one included', unit: COUNT },
      {
        name: 'deadlineSeconds',
        label: 'Event expires after',
        description: 'Not delivered by then, it fails',
        unit: { kind: 'period', seconds: 3_600, noun: 'hours' },
      },
    ],
  },
  {
    title: 'Failing Webhooks',
    description: 'When OpenFrame stops sending to an address that does not answer.',
    fields: [
      { name: 'breakerThreshold', label: 'Pause after', description: 'Failures in a row', unit: COUNT },
      {
        name: 'autoDisableAfterSeconds',
        label: 'Turn off after',
        description: 'Failing the whole time',
        unit: { kind: 'period', seconds: 86_400, noun: 'days' },
      },
    ],
  },
];

export const DELIVERY_FIELDS: DeliveryField[] = DELIVERY_SECTIONS.flatMap(section => section.fields);

/** A value as a person reads it: "3 days", "× 1.5", "20". */
export function formatDeliveryValue({ unit }: DeliveryField, value: number | null): string {
  if (value === null) return '';
  if (unit.kind === 'period') return formatSeconds(value);
  return unit.kind === 'factor' ? `× ${value}` : String(value);
}

/** What the field shows for a stored value, in the field's own unit. */
export function toFieldText({ unit }: DeliveryField, value: number | null): string {
  if (value === null) return '';
  return String(unit.kind === 'period' ? Number((value / unit.seconds).toFixed(2)) : value);
}

/** "1,000": the comma may stand for thousands, so the text is no number rather than 1. */
const GROUPED = /^[1-9]\d{0,2}(,\d{3})+$/;

/** The stored value for what was typed, with a point or a comma for decimals; `NaN` when it is no number. */
export function fromFieldText({ unit }: DeliveryField, text: string): number {
  const trimmed = text.trim();
  const typed = GROUPED.test(trimmed) ? Number.NaN : Number(trimmed.replace(',', '.'));
  return unit.kind === 'period' ? Math.round(typed * unit.seconds) : typed;
}

/**
 * The default of a value, where it can be told: the API answers only what runs, which is the default while the
 * workspace set nothing. The limit per webhook also follows the workspace's own, so there both must be unset.
 */
export function knownDefault({ name }: DeliveryField, { overrides, effective }: DeliverySettings): number | null {
  if (overrides[name] !== null) return null;
  if (name === 'maxConcurrentPerEndpoint' && overrides.maxConcurrent !== null) return null;
  return effective[name];
}
