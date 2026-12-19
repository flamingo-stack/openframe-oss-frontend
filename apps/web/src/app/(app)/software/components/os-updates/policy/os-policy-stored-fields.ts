import { graphql, readInlineData } from 'react-relay';
import type {
  osPolicyStoredFields_policy$data,
  osPolicyStoredFields_policy$key,
} from '@/__generated__/osPolicyStoredFields_policy.graphql';
import { DayOfWeek, OsProductType, OsUpdateIncidentSeverity } from '@/generated/schema-enums';
import {
  NEW_POLICY_VALUES,
  NO_PRODUCT_TYPE,
  type OsPolicyFormValues,
  RESTART_COUNTDOWNS,
  RESTART_DEADLINES,
} from './os-policy-schema';

/**
 * A stored policy whole: what its form starts from, and what `updateOsUpdatePolicy` must restate when only its devices
 * change (the API takes the whole policy). `@inline`, because plain functions read it.
 */
const osPolicyStoredFieldsFragment = graphql`
  fragment osPolicyStoredFields_policy on OsUpdatePolicy @inline {
    id
    name
    enabled
    restartDeadlineSeconds
    restartCountdownSeconds
    installWindow {
      daysOfWeek
      fromTime
      toTime
    }
    daysAfterRelease
    incidentSettings {
      createIncident
      severity
      createTicket
    }
    machineIds
    organizationIds
    osProductType
  }
`;

export type StoredOsPolicy = osPolicyStoredFields_policy$data;

export function readStoredPolicy(ref: osPolicyStoredFields_policy$key): StoredOsPolicy {
  return readInlineData(osPolicyStoredFieldsFragment, ref);
}

function optionOr<T extends { value: string }>(options: readonly T[], value: string, fallback: string): string {
  return options.some(option => option.value === value) ? value : fallback;
}

const knownDays = (days: readonly string[]) => Object.values(DayOfWeek).filter(day => days.includes(day));
const knownSeverity = (value: string | null | undefined) =>
  Object.values(OsUpdateIncidentSeverity).find(severity => severity === value) ?? null;
const knownProductType = (value: string | null | undefined) =>
  Object.values(OsProductType).find(type => type === value) ?? null;

/** The form's values for a stored policy; a value the form has no option for falls back to the default option. */
export function toFormValues(policy: StoredOsPolicy): OsPolicyFormValues {
  const window = policy.installWindow;
  return {
    name: policy.name,
    enabled: policy.enabled,
    restartDeadline:
      policy.restartDeadlineSeconds == null
        ? 'none'
        : optionOr(RESTART_DEADLINES, String(policy.restartDeadlineSeconds), NEW_POLICY_VALUES.restartDeadline),
    countdown: optionOr(
      RESTART_COUNTDOWNS,
      String(policy.restartCountdownSeconds ?? NEW_POLICY_VALUES.countdown),
      NEW_POLICY_VALUES.countdown,
    ),
    windowEnabled: Boolean(window),
    days: window ? knownDays(window.daysOfWeek) : NEW_POLICY_VALUES.days,
    fromTime: window?.fromTime ?? NEW_POLICY_VALUES.fromTime,
    toTime: window?.toTime ?? NEW_POLICY_VALUES.toTime,
    daysAfterRelease: policy.daysAfterRelease,
    createIncident: policy.incidentSettings.createIncident,
    severity: knownSeverity(policy.incidentSettings.severity) ?? NEW_POLICY_VALUES.severity,
    createTicket: policy.incidentSettings.createTicket,
    organizationIds: [...policy.organizationIds],
    osProductType: knownProductType(policy.osProductType) ?? NO_PRODUCT_TYPE,
  };
}

/**
 * The stored policy restated field for field with other devices: what adding one device to it sends. Unlike the form's
 * `toPolicyInput(toFormValues(...))` it keeps a value the form has no option for (a deadline set through the API).
 */
export function storedPolicyInput(policy: StoredOsPolicy, machineIds: readonly string[]) {
  const settings = policy.incidentSettings;
  const window = policy.installWindow;
  return {
    name: policy.name,
    enabled: policy.enabled,
    restartDeadlineSeconds: policy.restartDeadlineSeconds ?? null,
    restartCountdownSeconds: policy.restartDeadlineSeconds == null ? null : (policy.restartCountdownSeconds ?? null),
    installWindow: window
      ? { daysOfWeek: knownDays(window.daysOfWeek), fromTime: window.fromTime, toTime: window.toTime }
      : null,
    daysAfterRelease: policy.daysAfterRelease,
    incidentSettings: {
      createIncident: settings.createIncident,
      severity: settings.createIncident ? knownSeverity(settings.severity) : null,
      createTicket: settings.createIncident && settings.createTicket,
    },
    machineIds: [...machineIds],
    organizationIds: policy.organizationIds.length > 0 ? [...policy.organizationIds] : null,
    osProductType: knownProductType(policy.osProductType),
  };
}
