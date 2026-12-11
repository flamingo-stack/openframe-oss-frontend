import { describe, expect, it } from 'vitest';
import { MdmProfileSeverity } from '@/generated/schema-enums';
import {
  getTicketStatusId,
  isProfileRetryAvailable,
  isProfileTooLarge,
  MAX_PROFILE_BYTES,
  profileIncidentSummary,
  profileFormSchema,
  profileRuleInput,
  profileTicketSummary,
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

  it("refuses a profile over the API's 1.5 MiB, counted in UTF-8 bytes", () => {
    const oversized = 'é'.repeat(MAX_PROFILE_BYTES / 2 + 1);
    expect(oversized.length).toBeLessThan(MAX_PROFILE_BYTES);
    expect(profileFormSchema.safeParse({ ...values, payload: oversized }).success).toBe(false);
  });

  it('measures the payload that is sent, without the XML declaration it drops', () => {
    const declaration = '<?xml version="1.0" encoding="utf-8"?>';
    const atCap = 'a'.repeat(MAX_PROFILE_BYTES);
    expect(isProfileTooLarge(declaration + atCap)).toBe(false);
    expect(isProfileTooLarge(atCap + 'a')).toBe(true);
  });

  it('allows automatic tickets without an assignee', () => {
    expect(profileFormSchema.parse(values).incidentRule.ticketAssigneeId).toBeNull();
  });
});

describe('Windows MDM profile actions', () => {
  it('states the incident and ticket settings as the profile page draws them', () => {
    expect(profileIncidentSummary(rule)).toBe('On · Medium severity');
    expect(profileIncidentSummary({ ...rule, createIncident: false })).toBe('Off');
    expect(profileTicketSummary(rule, { status: 'Tech Required', assignee: null })).toBe(
      'On · Tech Required · Unassigned',
    );
    expect(profileTicketSummary(rule)).toBe('On');
    expect(profileTicketSummary({ ...rule, createTicket: false })).toBe('Off');
    expect(profileTicketSummary({ ...rule, createIncident: false })).toBe('Off');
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

describe('Windows MDM profile rule input', () => {
  it('sends a ticket status and technician only while automatic tickets are on', () => {
    const chosen = {
      ...rule,
      severity: MdmProfileSeverity.MEDIUM,
      ticketStatusId: 'status-1',
      ticketAssigneeId: 'tech-1',
    };
    expect(profileRuleInput(chosen)).toEqual(chosen);
    expect(profileRuleInput({ ...chosen, createTicket: false })).toEqual({
      ...chosen,
      createTicket: false,
      ticketStatusId: null,
      ticketAssigneeId: null,
    });
  });

  it('sends no tickets for a rule without incidents, which the API would refuse', () => {
    const draft = { ...rule, severity: MdmProfileSeverity.MEDIUM, createIncident: false, ticketStatusId: 'status-1' };
    expect(profileRuleInput(draft)).toEqual({
      ...draft,
      createTicket: false,
      ticketStatusId: null,
      ticketAssigneeId: null,
    });
  });
});
