import { describe, expect, it, vi } from 'vitest';
import { DayOfWeek, OsProductType, OsUpdateIncidentSeverity } from '@/generated/schema-enums';
import { incidentSettingsRef, storedPolicy } from './os-policy-fixture';
import { NEW_POLICY_VALUES, newPolicyValues, osPolicySchema, toPolicyInput } from './os-policy-schema';
import { storedPolicyInput, toFormValues } from './os-policy-stored-fields';

// vitest runs without the Relay transform: the module's graphql tag must not run.
vi.mock('react-relay', () => ({ graphql: () => null, readInlineData: (_fragment: unknown, ref: unknown) => ref }));

/** A value a newer server may send that this build's schema does not list. */
const unknownValue = <T>(value: string) => value as T;

describe('storedPolicyInput', () => {
  it('restates every stored field and swaps only the devices', () => {
    expect(storedPolicyInput(storedPolicy(), ['m-1', 'm-2', 'm-3'], true)).toEqual({
      name: 'Workstations',
      enabled: true,
      restartDeadlineSeconds: 604800,
      restartCountdownSeconds: 300,
      installWindow: { daysOfWeek: [DayOfWeek.MONDAY, DayOfWeek.FRIDAY], fromTime: '01:00', toTime: '05:00' },
      daysAfterRelease: 3,
      incidentSettings: {
        createIncident: true,
        severity: OsUpdateIncidentSeverity.HIGH,
        createTicket: true,
        ticketStatusId: null,
        ticketAssigneeId: null,
      },
      machineIds: ['m-1', 'm-2', 'm-3'],
      organizationIds: ['org-1'],
      osProductType: OsProductType.WORKSTATION,
    });
  });

  it('keeps a deadline the form has no option for', () => {
    expect(storedPolicyInput(storedPolicy({ restartDeadlineSeconds: 7200 }), [], true).restartDeadlineSeconds).toBe(
      7200,
    );
  });

  it('drops the countdown when there is no deadline', () => {
    const input = storedPolicyInput(storedPolicy({ restartDeadlineSeconds: null }), [], true);
    expect(input.restartDeadlineSeconds).toBeNull();
    expect(input.restartCountdownSeconds).toBeNull();
  });

  it('sends no organizations as null: every customer', () => {
    expect(storedPolicyInput(storedPolicy({ organizationIds: [] }), [], true).organizationIds).toBeNull();
  });

  it('drops values the schema does not know', () => {
    const input = storedPolicyInput(
      storedPolicy({
        installWindow: {
          daysOfWeek: [DayOfWeek.MONDAY, unknownValue<DayOfWeek>('FUNDAY')],
          fromTime: '01:00',
          toTime: '05:00',
        },
        incidentSettings: incidentSettingsRef({
          severity: unknownValue<OsUpdateIncidentSeverity>('APOCALYPTIC'),
          createTicket: false,
        }),
        osProductType: unknownValue<OsProductType>('TOASTER'),
      }),
      [],
      true,
    );
    expect(input.installWindow?.daysOfWeek).toEqual([DayOfWeek.MONDAY]);
    // An incident needs a severity: one this build cannot name is sent as the default.
    expect(input.incidentSettings?.severity).toBe(OsUpdateIncidentSeverity.MEDIUM);
    expect(input.osProductType).toBeNull();
  });

  it('sends no severity and no ticket without an incident', () => {
    const input = storedPolicyInput(
      storedPolicy({
        incidentSettings: incidentSettingsRef({ createIncident: false }),
      }),
      [],
      true,
    );
    expect(input.incidentSettings).toMatchObject({ createIncident: false, severity: null, createTicket: false });
  });

  it("keeps the ticket's status and assignee, which no field shows", () => {
    const settings = incidentSettingsRef({ ticketStatusId: 'status-1', ticketAssigneeId: 'user-1' });
    const policy = storedPolicy({ incidentSettings: settings });
    expect(storedPolicyInput(policy, [], true).incidentSettings).toMatchObject({
      ticketStatusId: 'status-1',
      ticketAssigneeId: 'user-1',
    });
    expect(toPolicyInput(toFormValues(policy), [], true).incidentSettings).toMatchObject({
      ticketStatusId: 'status-1',
      ticketAssigneeId: 'user-1',
    });
  });
});

describe('without grouped incidents (incident-groups off)', () => {
  it('sends no incident and no ticket, whatever the policy or the form holds', () => {
    const policy = storedPolicy({
      incidentSettings: incidentSettingsRef({ createIncident: true, createTicket: true }),
    });
    expect(storedPolicyInput(policy, [], false).incidentSettings).toBeNull();
    expect(toPolicyInput(toFormValues(policy), [], false).incidentSettings).toBeNull();
  });
});

describe('a new policy', () => {
  it("starts from the tenant's incident defaults", () => {
    const values = newPolicyValues({
      createIncident: true,
      severity: OsUpdateIncidentSeverity.CRITICAL,
      createTicket: true,
      ticketStatusId: 'status-1',
      ticketAssigneeId: null,
    });
    expect(values).toMatchObject({
      createIncident: true,
      severity: OsUpdateIncidentSeverity.CRITICAL,
      createTicket: true,
      ticketStatusId: 'status-1',
    });
    expect(values.restartDeadline).toBe(NEW_POLICY_VALUES.restartDeadline);
  });

  it('starts with no ticket and the default severity when the defaults make no incident', () => {
    const values = newPolicyValues({
      createIncident: false,
      severity: null,
      createTicket: true,
      ticketStatusId: null,
      ticketAssigneeId: null,
    });
    expect(values).toMatchObject({ createIncident: false, severity: NEW_POLICY_VALUES.severity, createTicket: false });
  });
});

describe('the form round trip', () => {
  it('writes back what it read', () => {
    const policy = storedPolicy();
    expect(toPolicyInput(toFormValues(policy), policy.machineIds, true)).toEqual(
      storedPolicyInput(policy, policy.machineIds, true),
    );
  });

  it('keeps a deadline and a countdown the form does not offer', () => {
    const policy = storedPolicy({ restartDeadlineSeconds: 172800, restartCountdownSeconds: 42 });
    const values = osPolicySchema.parse(toFormValues(policy));
    expect(toPolicyInput(values, [], true)).toMatchObject({
      restartDeadlineSeconds: 172800,
      restartCountdownSeconds: 42,
    });
  });

  it('reads a policy with no deadline as "When the user restarts"', () => {
    expect(toFormValues(storedPolicy({ restartDeadlineSeconds: null })).restartDeadline).toBe('none');
  });
});

describe('the policy form rules', () => {
  const issues = (overrides: Partial<typeof NEW_POLICY_VALUES>) => {
    const result = osPolicySchema.safeParse({ ...NEW_POLICY_VALUES, name: 'Policy', ...overrides });
    return result.success ? [] : result.error.issues.map(issue => issue.path.join('.'));
  };

  it('accepts the new policy defaults', () => {
    expect(issues({})).toEqual([]);
  });

  it('wants at least one day in an install window', () => {
    expect(issues({ windowEnabled: true, days: [] })).toEqual(['days']);
    expect(issues({ windowEnabled: false, days: [] })).toEqual([]);
  });

  it('wants an install window to end at another hour', () => {
    expect(issues({ windowEnabled: true, fromTime: '03:00', toTime: '03:00' })).toEqual(['toTime']);
  });

  it('wants a name', () => {
    expect(issues({ name: '   ' })).toEqual(['name']);
  });
});
