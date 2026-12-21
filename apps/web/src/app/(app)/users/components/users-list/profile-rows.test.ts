import { describe, expect, it, vi } from 'vitest';
import type { profileRows_leftOut$key } from '@/__generated__/profileRows_leftOut.graphql';
import type { profileRows_profile$key } from '@/__generated__/profileRows_profile.graphql';
import { userStatusTag } from '../../utils/user-presentation';
import { toLeftOutRow, toProfileRow } from './profile-rows';

// The `graphql` tag needs the Relay transform, which vitest has no equivalent of; an @inline read hands back the
// record it was given.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
}));

const noDevices = { managed: [], unmanaged: [] };

function account(overrides: Record<string, unknown> = {}) {
  return {
    id: 'acc-1',
    source: 'MICROSOFT_365',
    signInName: 'ann@contoso.com',
    status: 'ACTIVE',
    statusReason: null,
    statusDetail: null,
    topAdmin: 'NO',
    lastSignInAt: null,
    signInData: 'READ',
    connection: { name: 'Contoso', provider: 'MICROSOFT_365' },
    licenses: [],
    devices: noDevices,
    ...overrides,
  };
}

function profile(overrides: Record<string, unknown> = {}): profileRows_profile$key {
  return {
    id: 'p-1',
    displayName: 'Ann Lee',
    jobTitle: null,
    email: null,
    deprovisionedSince: null,
    customers: [],
    phones: [],
    devices: [],
    directoryAccounts: [account()],
    ...overrides,
  } as unknown as profileRows_profile$key;
}

describe('toProfileRow', () => {
  it('opens the profile and puts the title and the address under the name', () => {
    const row = toProfileRow(profile({ jobTitle: 'Accountant', email: 'ann@contoso.com' }));
    expect(row.href).toBe('/users/details?id=p-1');
    expect(row.email).toBe('Accountant · ann@contoso.com');
  });

  it('falls back to an account sign-in name for the address', () => {
    expect(toProfileRow(profile()).email).toBe('ann@contoso.com');
  });

  it('shows the first phone with its type, and none when there is none', () => {
    const row = toProfileRow(
      profile({
        phones: [
          { number: '+1 555 0100', type: 'WORK' },
          { number: '+1 555 0101', type: 'MOBILE' },
        ],
      }),
    );
    expect(row.phone).toEqual({ number: '+1 555 0100', type: 'Work' });
    expect(toProfileRow(profile()).phone).toBeNull();
  });

  it('shows a contact as Contact, with no sign-in line', () => {
    const row = toProfileRow(profile({ directoryAccounts: [] }));
    expect(row.status).toEqual({ label: 'Contact', variant: 'grey' });
    expect(row.statusNote).toBeNull();
    expect(row.tenant).toBeNull();
  });

  it('shows the Deprovisioned mark with its date over any account status', () => {
    const row = toProfileRow(
      profile({ deprovisionedSince: '2026-12-01T10:00:00Z', directoryAccounts: [account({ status: 'SUSPENDED' })] }),
    );
    expect(row.status).toEqual(userStatusTag('DEPROVISIONED'));
    expect(row.statusTooltip).toMatch(/^Deprovisioned since /);
  });

  it('merges two accounts to the most active status and names each in the tooltip', () => {
    const row = toProfileRow(
      profile({
        directoryAccounts: [
          account({ status: 'SUSPENDED' }),
          account({ id: 'acc-2', status: 'ACTIVE', connection: { name: 'Fabrikam', provider: 'MICROSOFT_365' } }),
        ],
      }),
    );
    expect(row.status).toEqual(userStatusTag('ACTIVE'));
    expect(row.statusTooltip).toContain('Contoso: Suspended');
    expect(row.statusTooltip).toContain('Fabrikam: Active');
  });

  it('lists a licence once when two accounts hold it', () => {
    const e3 = { skuId: 'sku-e3', name: 'Microsoft 365 E3' };
    const row = toProfileRow(
      profile({ directoryAccounts: [account({ licenses: [e3] }), account({ id: 'acc-2', licenses: [e3] })] }),
    );
    expect(row.licenses).toEqual(['Microsoft 365 E3']);
  });

  it('lists the devices the person is the primary user of, by name, not the directory accounts devices (F136)', () => {
    const row = toProfileRow(
      profile({
        devices: [
          { machine: { machineId: 'm-1', nickname: null, displayName: 'NW-LT-0455', hostname: 'nw-lt-0455' } },
          { machine: { machineId: 'm-2', nickname: null, displayName: null, hostname: 'nw-ws-040' } },
          { machine: { machineId: 'm-3', nickname: null, displayName: null, hostname: null } },
          { machine: { machineId: 'm-4', nickname: 'Front desk', displayName: 'NW-WS-041', hostname: 'nw-ws-041' } },
        ],
        directoryAccounts: [
          account({ devices: { managed: [], unmanaged: [{ directoryDevice: { displayName: 'PC-1' } }] } }),
        ],
      }),
    );
    expect(row.devices).toEqual(['NW-LT-0455', 'nw-ws-040', 'm-3', 'Front desk']);
    expect(toProfileRow(profile()).devices).toEqual([]);
  });
});

describe('toLeftOutRow', () => {
  it('shows Left out with the reason and keeps the directory status readable', () => {
    const row = toLeftOutRow({
      id: 'lo-1',
      reason: 'GUEST',
      account: {
        ...account({ id: 'acc-9', status: 'SUSPENDED' }),
        displayName: 'Guest User',
        email: null,
        customers: [],
      },
    } as unknown as profileRows_leftOut$key);
    expect(row.status).toEqual({ label: 'Left out', variant: 'grey' });
    expect(row.statusNote).toBe('Guest account');
    expect(row.statusTooltip).toBe('In the directory: Suspended');
    expect(row.href).toBe('/users/details?id=acc-9');
    expect(row.email).toBe('ann@contoso.com');
    expect(row.phone).toBeNull();
    // This is a person sends the account behind the row, never the row's own `left-out:` id.
    expect(row.directoryAccountId).toBe('acc-9');
  });

  it('shows why a profile marked Not a person and an account unlinked by hand are left out', () => {
    const leftOut = (reason: string) =>
      toLeftOutRow({
        id: 'lo-2',
        reason,
        account: { ...account(), displayName: 'Scanner', email: null, customers: [] },
      } as unknown as profileRows_leftOut$key).statusNote;
    expect(leftOut('NOT_A_PERSON')).toBe('Marked not a person');
    expect(leftOut('UNLINKED')).toBe('Unlinked by hand');
  });
});
