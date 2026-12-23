import { z } from 'zod';
import {
  DELIVERY_FIELDS,
  type DeliveryField,
  type DeliverySettings,
  type DeliveryValueName,
  type DeliveryValues,
  formatDeliveryValue,
  fromFieldText,
  knownDefault,
  toFieldText,
} from './delivery-settings-fields';

export interface DeliveryFormData {
  enabled: boolean;
  /** Each value as typed, in its field's unit; empty takes the default. */
  values: Record<DeliveryValueName, string>;
}

function mapFields<T>(read: (field: DeliveryField) => T): Record<DeliveryValueName, T> {
  return Object.fromEntries(DELIVERY_FIELDS.map(field => [field.name, read(field)])) as Record<DeliveryValueName, T>;
}

export function deliveryFormValues({ enabled, overrides }: DeliverySettings): DeliveryFormData {
  return { enabled, values: mapFields(field => toFieldText(field, overrides[field.name])) };
}

/** "From 1 to 100", in the field's reading form. */
export function boundsText(field: DeliveryField, { minimum, maximum }: DeliverySettings): string {
  return `From ${formatDeliveryValue(field, minimum[field.name])} to ${formatDeliveryValue(field, maximum[field.name])}`;
}

/**
 * The values the form stands for; `null` is back to the default. A field left as it was keeps the stored value: the
 * field shows it rounded to its unit.
 */
export function toDeliveryOverrides(
  values: DeliveryFormData['values'],
  { overrides }: DeliverySettings,
): DeliveryValues {
  return mapFields(field => {
    const text = values[field.name].trim();
    if (text === '') return null;
    const stored = overrides[field.name];
    return text === toFieldText(field, stored) ? stored : fromFieldText(field, text);
  });
}

function valueError(field: DeliveryField, value: number | null, settings: DeliverySettings): string | null {
  if (value === null) return null;
  if (!Number.isFinite(value)) return 'Enter a number';
  if (field.unit.kind === 'count' && !Number.isInteger(value)) return 'Enter a whole number';
  const minimum = settings.minimum[field.name];
  const maximum = settings.maximum[field.name];
  const outside = (minimum !== null && value < minimum) || (maximum !== null && value > maximum);
  return outside ? boundsText(field, settings) : null;
}

/** The limit per webhook against the workspace's own, where both can be told. */
function perWebhookError(next: DeliveryValues, settings: DeliverySettings): string | null {
  const totalField = DELIVERY_FIELDS.find(field => field.name === 'maxConcurrent');
  const total = next.maxConcurrent ?? (totalField ? knownDefault(totalField, settings) : null);
  const perWebhook = next.maxConcurrentPerEndpoint;
  if (perWebhook === null || total === null || perWebhook <= total) return null;
  return `Not more than Requests at once (${total})`;
}

/** The form's rules, from the bounds the API answered. */
export function deliveryFormSchema(settings: DeliverySettings) {
  return z
    .object({ enabled: z.boolean(), values: z.object(mapFields(() => z.string())) })
    .superRefine(({ values }, context) => {
      const next = toDeliveryOverrides(values, settings);
      for (const field of DELIVERY_FIELDS) {
        const message =
          valueError(field, next[field.name], settings) ??
          (field.name === 'maxConcurrentPerEndpoint' ? perWebhookError(next, settings) : null);
        if (message) context.addIssue({ code: 'custom', path: ['values', field.name], message });
      }
    });
}
