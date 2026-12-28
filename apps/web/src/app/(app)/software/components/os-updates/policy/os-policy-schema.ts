import { z } from 'zod';
import { DayOfWeek, OsProductType, OsUpdateIncidentSeverity } from '@/generated/schema-enums';
import { DEFAULT_INCIDENT_SEVERITY, type IncidentSettings, incidentSettingsInput } from '../shared/incident-settings';
import { NO_PRODUCT_TYPE } from '../shared/os-update-presentation';

/** How long a working user may put the restart off (design P2), in seconds; `none` = when the user restarts. */
export const RESTART_DEADLINES = [
  { value: '86400', label: '1 day after the first ask' },
  { value: '259200', label: '3 days after the first ask' },
  { value: '604800', label: '7 days after the first ask' },
  { value: '1209600', label: '14 days after the first ask' },
  { value: '2592000', label: '30 days after the first ask' },
  { value: 'none', label: 'When the user restarts' },
] as const;

export const RESTART_COUNTDOWNS = [
  { value: '60', label: '1 minute' },
  { value: '300', label: '5 minutes' },
  { value: '600', label: '10 minutes' },
  { value: '900', label: '15 minutes' },
  { value: '1800', label: '30 minutes' },
] as const;

/** Whole hours of the day, the install window's From / To (the device's local time). */
export const WINDOW_TIMES = Array.from({ length: 24 }, (_, hour) => `${String(hour).padStart(2, '0')}:00`);

export const osPolicySchema = z
  .object({
    name: z.string().trim().min(1, 'Policy name is required').max(100, 'Policy name is too long'),
    enabled: z.boolean(),
    // Any number of seconds, not only the offered ones: Mingo and the API set others, and Save must keep them.
    restartDeadline: z.string().regex(/^(none|\d+)$/),
    countdown: z.string().regex(/^\d+$/),
    windowEnabled: z.boolean(),
    days: z.array(z.enum(Object.values(DayOfWeek) as [DayOfWeek, ...DayOfWeek[]])),
    fromTime: z.string(),
    toTime: z.string(),
    daysAfterRelease: z
      .number({ message: 'Days after release must be a number' })
      .int('Days after release must be a whole number')
      .min(0, 'Days after release is 0 or more')
      .max(365, 'Days after release is at most 365'),
    createIncident: z.boolean(),
    severity: z.enum(
      Object.values(OsUpdateIncidentSeverity) as [OsUpdateIncidentSeverity, ...OsUpdateIncidentSeverity[]],
    ),
    createTicket: z.boolean(),
    ticketStatusId: z.string().nullable(),
    ticketAssigneeId: z.string().nullable(),
    organizationIds: z.array(z.string()),
    osProductType: z.enum([OsProductType.WORKSTATION, OsProductType.SERVER, NO_PRODUCT_TYPE]),
  })
  .superRefine((value, ctx) => {
    if (value.windowEnabled && value.days.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['days'], message: 'Pick at least one day for the install window' });
    }
    if (value.windowEnabled && value.fromTime === value.toTime) {
      ctx.addIssue({ code: 'custom', path: ['toTime'], message: 'The install window must end at another hour' });
    }
  });

/** For a person limited to some customers: a policy with none is one for every customer, which the backend refuses. */
export const limitedOsPolicySchema = osPolicySchema.refine(({ organizationIds }) => organizationIds.length > 0, {
  path: ['organizationIds'],
  message: 'Pick at least one of your customers',
  // Beside the other fields' errors, not only once they are gone.
  when: () => true,
});

export type OsPolicyFormValues = z.infer<typeof osPolicySchema>;

export const NEW_POLICY_VALUES: OsPolicyFormValues = {
  name: '',
  enabled: true,
  restartDeadline: '604800',
  countdown: '300',
  windowEnabled: false,
  days: Object.values(DayOfWeek),
  fromTime: '01:00',
  toTime: '05:00',
  daysAfterRelease: 0,
  createIncident: false,
  severity: DEFAULT_INCIDENT_SEVERITY,
  createTicket: false,
  ticketStatusId: null,
  ticketAssigneeId: null,
  organizationIds: [],
  osProductType: OsProductType.WORKSTATION,
};

/** A new policy's form: the design's defaults, with the incident settings the tenant keeps for new policies. */
export function newPolicyValues(incidentDefaults: IncidentSettings): OsPolicyFormValues {
  return {
    ...NEW_POLICY_VALUES,
    createIncident: incidentDefaults.createIncident,
    severity: incidentDefaults.severity ?? DEFAULT_INCIDENT_SEVERITY,
    createTicket: incidentDefaults.createIncident && incidentDefaults.createTicket,
    ticketStatusId: incidentDefaults.ticketStatusId,
    ticketAssigneeId: incidentDefaults.ticketAssigneeId,
  };
}

/** The devices half of a save. */
export interface PolicyDevicesInput {
  machineIds: readonly string[];
  /** Some of them are taken from other policies, which the user confirmed. */
  moveDevices: boolean;
}

/**
 * `OsUpdatePolicyInput` from the form and the picked devices. Without grouped incidents (`incident-groups` off) the
 * policy is sent with no incident and no ticket (`incidentSettings: null`), whatever the form holds. `moveDevices` only
 * when the form's own picks come from other policies: without it the backend refuses a device that another policy took
 * after the form read it, instead of taking it back unasked.
 */
export function toPolicyInput(
  values: OsPolicyFormValues,
  { machineIds, moveDevices }: PolicyDevicesInput,
  incidentsGrouped: boolean,
) {
  const deadline = values.restartDeadline === 'none' ? null : Number(values.restartDeadline);
  return {
    name: values.name.trim(),
    enabled: values.enabled,
    restartDeadlineSeconds: deadline,
    restartCountdownSeconds: deadline === null ? null : Number(values.countdown),
    installWindow: values.windowEnabled
      ? { daysOfWeek: values.days, fromTime: values.fromTime, toTime: values.toTime }
      : null,
    daysAfterRelease: values.daysAfterRelease,
    incidentSettings: incidentsGrouped ? incidentSettingsInput(values) : null,
    machineIds: [...machineIds],
    moveDevices,
    organizationIds: values.organizationIds.length > 0 ? values.organizationIds : null,
    osProductType: values.osProductType === NO_PRODUCT_TYPE ? null : values.osProductType,
  };
}
