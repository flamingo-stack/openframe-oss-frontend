import { describe, expect, it } from 'vitest';
import {
  getTicketStatusId,
  isProfileRetryAvailable,
  profileFailureSummary,
  profileFormSchema,
} from './profile-contract';

const payload =
  '<Replace><Item><Target><LocURI>./Device/Vendor/MSFT/Policy/Config/Camera/AllowCamera</LocURI></Target><Data>0</Data></Item></Replace>';
const rule = {
  createIncident: true,
  severity: 'MEDIUM',
  createTicket: true,
  ticketStatusId: null,
  ticketAssigneeId: null,
};
const values = { name: 'Turn off the camera', organizationIds: ['customer-1'], payload, incidentRule: rule };

describe('Windows MDM profile form', () => {
  it('requires at least one explicitly selected customer', () => {
    expect(profileFormSchema.safeParse({ ...values, organizationIds: [] }).success).toBe(false);
  });

  it('preserves the uploaded XML exactly', () => {
    const submitted = '\n' + payload + '\n';
    expect(profileFormSchema.parse({ ...values, payload: submitted }).payload).toBe(submitted);
  });

  it('allows automatic tickets without an assignee', () => {
    expect(profileFormSchema.parse(values).incidentRule.ticketAssigneeId).toBeNull();
  });
});

describe('Windows MDM profile actions', () => {
  it('distinguishes defaults, disabled incidents, and automatic tickets', () => {
    expect(profileFailureSummary()).toBe('Use Incident Defaults');
    expect(profileFailureSummary({ ...rule, createIncident: false })).toBe('Off · No incident');
    expect(profileFailureSummary({ ...rule, createTicket: false })).toBe('Medium · Incident');
    expect(profileFailureSummary(rule)).toBe('Medium · Incident + ticket');
  });

  it('only offers Retry for failed, assigned profiles', () => {
    expect(isProfileRetryAvailable('FAILED', 'profile-1')).toBe(true);
    expect(isProfileRetryAvailable('FAILED', null)).toBe(false);
    expect(isProfileRetryAvailable('PENDING', 'profile-1')).toBe(false);
    expect(isProfileRetryAvailable('VERIFYING', 'profile-1')).toBe(false);
    expect(isProfileRetryAvailable('VERIFIED', 'profile-1')).toBe(false);
  });

  it('prefills the tenant Tech Required status when no status was selected', () => {
    const statuses = [
      { id: 'ai-review', kind: 'AI_ASSISTANCE', isSystem: true },
      { id: 'default-tech', kind: 'TECH_REQUIRED', isSystem: true },
      { id: 'value-selected', kind: 'CUSTOM', isSystem: false },
    ];
    expect(getTicketStatusId(null, statuses)).toBe('default-tech');
    expect(getTicketStatusId('value-selected', statuses)).toBe('value-selected');
  });
});
