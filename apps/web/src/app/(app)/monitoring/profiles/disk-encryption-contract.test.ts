import { describe, expect, it } from 'vitest';
import { admitsBuiltInRow, diskEncryptionListRow, profileHref } from './disk-encryption-contract';
import type { ProfileListItem } from './profile-row';

const COUNTS = {
  organizationIds: ['org-n', 'org-h'],
  encrypted: 3,
  encrypting: 1,
  verifying: 2,
  pending: 0,
  failed: 1,
};

const NO_FILTER = { organizationIds: [], statuses: [] };

describe('diskEncryptionListRow', () => {
  it('counts an encrypted PC verified, one encrypting or verifying on its way, and a failed one failed', () => {
    expect(diskEncryptionListRow(COUNTS)).toMatchObject({
      name: 'Disk encryption',
      organizationIds: ['org-n', 'org-h'],
      verified: 3,
      verifying: 3,
      pending: 0,
      failed: 1,
      createdAt: null,
      incidentRule: { createIncident: true, severity: 'HIGH' },
      builtIn: true,
    });
  });

  it('counts nothing before OpenFrame reads the PCs', () => {
    const row = diskEncryptionListRow({
      organizationIds: [],
      encrypted: null,
      encrypting: null,
      verifying: null,
      pending: null,
      failed: null,
    });
    expect([row.verified, row.verifying, row.pending, row.failed]).toEqual([0, 0, 0, 0]);
  });
});

describe('profileHref', () => {
  it('opens the built-in row on its own page and a profile on the profile’s', () => {
    expect(profileHref(diskEncryptionListRow(COUNTS))).toBe('/monitoring/profiles/disk-encryption');
    const custom = { id: 'p-1', createdAt: '2026-12-08T10:00:00Z' } as unknown as ProfileListItem;
    expect(profileHref(custom)).toBe('/monitoring/profiles/details?id=p-1');
  });
});

describe('admitsBuiltInRow', () => {
  const row = diskEncryptionListRow(COUNTS);

  it('lets it through with no search or filter, and by its name', () => {
    expect(admitsBuiltInRow(row, { search: '', filter: NO_FILTER })).toBe(true);
    expect(admitsBuiltInRow(row, { search: 'ENCRYPT', filter: NO_FILTER })).toBe(true);
    expect(admitsBuiltInRow(row, { search: 'clipboard', filter: NO_FILTER })).toBe(false);
  });

  it('lets it through for one of its customers only', () => {
    const filter = (organizationIds: string[]) => ({ search: '', filter: { ...NO_FILTER, organizationIds } });
    expect(admitsBuiltInRow(row, filter(['org-x', 'org-h']))).toBe(true);
    expect(admitsBuiltInRow(row, filter(['org-x']))).toBe(false);
  });

  it('lets it through when one of the chosen statuses has a PC', () => {
    const filter = (statuses: ('VERIFIED' | 'VERIFYING' | 'PENDING' | 'FAILED')[]) => ({
      search: '',
      filter: { ...NO_FILTER, statuses },
    });
    expect(admitsBuiltInRow(row, filter(['FAILED']))).toBe(true);
    expect(admitsBuiltInRow(row, filter(['PENDING']))).toBe(false);
    expect(admitsBuiltInRow(row, filter(['PENDING', 'VERIFYING']))).toBe(true);
  });
});
