/** The words of a person's page (17tkuw6j0au; Figma "IAM 20261225"). */
import { describe, expect, it } from 'vitest';
import { formatDate } from '@/lib/format-date';
import { asInstant, parseInstant } from '@/lib/graphql-scalars';
import {
  adminRoleValue,
  deletedNotice,
  directoryNames,
  firstPlusMore,
  howLinkedLabel,
  isContact,
  isKeptLink,
  isLiveAccount,
  linkedAccountStatus,
  liveDetailValue,
  personStatus,
  personSubtitle,
  phoneCellLabel,
} from './person-presentation';

describe('the title', () => {
  it('says the job title at the customer, or the part that is known', () => {
    const northwind = { name: 'Northwind Logistics' };
    expect(personSubtitle('Operations Manager', [northwind])).toBe('Operations Manager at Northwind Logistics');
    expect(personSubtitle('Operations Manager', [northwind, { name: 'Acme' }])).toBe(
      'Operations Manager at Northwind Logistics +1',
    );
    expect(personSubtitle(null, [northwind])).toBe('Northwind Logistics');
    expect(personSubtitle('Operations Manager', [])).toBe('Operations Manager');
    expect(personSubtitle(null, [])).toBeUndefined();
  });

  it('counts what follows the first', () => {
    expect(firstPlusMore([])).toBeNull();
    expect(firstPlusMore(['a'])).toBe('a');
    expect(firstPlusMore(['a', 'b', 'c'])).toBe('a +2');
  });
});

describe('deletedNotice', () => {
  const since = asInstant('2026-12-01T10:00:00Z');
  const onDec1 = formatDate(parseInstant(since) ?? new Date(Number.NaN));
  const notice = (systems: string[], now: string) =>
    deletedNotice({ name: 'Priya Raman', since, systems }, new Date(now));

  it('gives 30 days in Microsoft 365 and 20 in Google Workspace', () => {
    expect(notice(['MICROSOFT_365'], '2026-12-30T00:00:00Z')).toEqual({
      title: `Deleted in Microsoft 365 on ${onDec1}`,
      restore: 'If the account is restored in Microsoft 365 within 30 days, Priya Raman returns to this same profile.',
    });
    expect(notice(['GOOGLE_WORKSPACE'], '2026-12-20T00:00:00Z').restore).toContain(
      'in Google Workspace within 20 days',
    );
  });

  it('drops the promise once the directory no longer keeps the account', () => {
    expect(notice(['MICROSOFT_365'], '2027-01-02T00:00:00Z').restore).toBeNull();
    expect(notice(['GOOGLE_WORKSPACE'], '2026-12-22T00:00:00Z').restore).toBeNull();
  });

  it('names both directories, and only the one that still keeps its account', () => {
    const both = notice(['MICROSOFT_365', 'GOOGLE_WORKSPACE'], '2026-12-25T00:00:00Z');
    expect(both.title).toContain('Deleted in Microsoft 365 and Google Workspace');
    expect(both.restore).toContain('in Microsoft 365 within 30 days,');
    expect(both.restore).not.toContain('Google');
  });

  it('says "the directory" for a person whose links are all unlinked', () => {
    expect(notice([], '2026-12-02T00:00:00Z')).toEqual({
      title: `Deleted in the directory on ${onDec1}`,
      restore: null,
    });
  });
});

describe('linked accounts', () => {
  it('says how each was linked', () => {
    expect(howLinkedLabel('AUTO')).toBe('Auto');
    expect(howLinkedLabel('HAND')).toBe('Manually');
    expect(howLinkedLabel('IMPORT')).toBe('IMPORT');
  });

  it("shows the account's own status, and Deprovisioned for one gone from its directory", () => {
    expect(linkedAccountStatus('ACTIVE', 'ACTIVE')).toBe('Active');
    expect(linkedAccountStatus('BLOCKED_IN_SYSTEM', 'DEPROVISIONED')).toBe('Deprovisioned');
    expect(linkedAccountStatus('GONE', null)).toBe('Deprovisioned');
    expect(linkedAccountStatus('BLOCKED_IN_SYSTEM', null)).toBe('Suspended');
    expect(linkedAccountStatus('ACTIVE', undefined)).toBe('Active');
  });

  it('keeps every link but an unlinked one, and calls no link at all a contact', () => {
    expect(['ACTIVE', 'BLOCKED_IN_SYSTEM', 'GONE', 'UNLINKED'].filter(isKeptLink)).toEqual([
      'ACTIVE',
      'BLOCKED_IN_SYSTEM',
      'GONE',
    ]);
    expect(isContact([])).toBe(true);
    expect(isContact([{ state: 'UNLINKED' }])).toBe(false);
    expect(isLiveAccount({ status: 'SUSPENDED' })).toBe(true);
    expect(isLiveAccount({ status: 'DEPROVISIONED' })).toBe(false);
  });

  it('names each directory once', () => {
    expect(directoryNames(['MICROSOFT_365', 'MICROSOFT_365'])).toBe('Microsoft 365');
    expect(directoryNames(['MICROSOFT_365', 'GOOGLE_WORKSPACE'])).toBe('Microsoft 365 and Google Workspace');
  });
});

describe('the Overview', () => {
  it('names a phone by its type', () => {
    expect(phoneCellLabel('WORK')).toBe('Work Phone');
    expect(phoneCellLabel('MOBILE')).toBe('Mobile');
    // A type this build does not know is its code, as everywhere.
    expect(phoneCellLabel('FAX')).toBe('FAX Phone');
  });

  it('has a status only for someone who is not a plain user', () => {
    const user = { notAPerson: false, deprovisionedSince: null, linkedAccounts: [{}] };
    expect(personStatus(user)).toBeNull();
    expect(personStatus({ ...user, linkedAccounts: [] })).toBe('Contact');
    expect(personStatus({ ...user, deprovisionedSince: '2026-12-01T10:00:00Z' })).toBe('Deprovisioned');
    expect(personStatus({ ...user, notAPerson: true, deprovisionedSince: '2026-12-01T10:00:00Z' })).toBe('Left out');
  });

  it('lists every admin role, and tells none from not read', () => {
    expect(adminRoleValue('YES', 'MICROSOFT_365', { otherAdminRoles: ['Helpdesk Administrator'] })).toMatch(
      /^.+, Helpdesk Administrator$/,
    );
    expect(adminRoleValue('NO', 'MICROSOFT_365', { otherAdminRoles: [] })).toBe('None');
    expect(adminRoleValue('NO', 'MICROSOFT_365', { otherAdminRoles: null })).toBe('Not readable');
    expect(adminRoleValue('NO', 'MICROSOFT_365', null)).toBe('Not available');
  });
});

describe('a value read live from the directory', () => {
  it('tells a directory that has none from a read that failed', () => {
    expect(liveDetailValue({}, 'Operations')).toBe('Operations');
    expect(liveDetailValue({}, null)).toBeNull();
    expect(liveDetailValue({}, '')).toBeNull();
    expect(liveDetailValue(null, undefined)).toBe('Not available');
  });
});
