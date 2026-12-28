import { OsProductType } from '@/generated/schema-enums';
import {
  INCIDENT_SEVERITY_LABEL,
  NO_PRODUCT_TYPE,
  NO_PRODUCT_TYPE_LABEL,
  PRODUCT_TYPE_LABEL,
} from '../shared/os-update-presentation';
import { WINDOW_TIMES } from './os-policy-schema';
import type { OsPolicySelectOption } from './os-policy-select';

/** The install window's From / To. */
export const WINDOW_TIME_OPTIONS: readonly OsPolicySelectOption[] = WINDOW_TIMES.map(time => ({
  value: time,
  label: time,
}));

export const SEVERITY_OPTIONS: readonly OsPolicySelectOption[] = Object.entries(INCIDENT_SEVERITY_LABEL).map(
  ([value, label]) => ({ value, label }),
);

/** Device Type: the type whose new devices join the policy by themselves, or none. */
export const PRODUCT_TYPE_OPTIONS: readonly OsPolicySelectOption[] = [
  { value: OsProductType.WORKSTATION, label: PRODUCT_TYPE_LABEL.WORKSTATION },
  { value: OsProductType.SERVER, label: PRODUCT_TYPE_LABEL.SERVER },
  { value: NO_PRODUCT_TYPE, label: NO_PRODUCT_TYPE_LABEL, description: 'No device joins the policy by itself' },
];
