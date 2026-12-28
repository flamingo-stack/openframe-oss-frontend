import { describe, expect, it, vi } from 'vitest';
import type { profileRows_leftOut$key } from '@/__generated__/profileRows_leftOut.graphql';
import type { profileRows_profile$key } from '@/__generated__/profileRows_profile.graphql';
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
    connection: { name: 'Contoso' },
    licenses: [],
    devices: noDevices,
    ...overrides,
  };
}

function profile(overrides: Record<string, unknown> = {}): profileRows_profile$key {
  return {
    id: 'p-1',
    displayName: 'Ann Lee',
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
  it('opens the profile and shows its address', () => {
    const row = toProfileRow(profile({ email: 'ann.lee@contoso.com' }));
    expect(row.href).toBe('/users/details?id=p-1');
    expect(row.email).toBe('ann.lee@contoso.com');
  });

  it('falls back to an account sign-in name for the address', () => {
    expect(toProfileRow(profile()).email).toBe('ann@contoso.com');
    expect(toProfileRow(profile({ directoryAccounts: [] })).email).toBeNull();
  });

  it('shows the first phone number, and none when there is none', () => {
    const row = toProfileRow(profile({ phones: [{ number: '+1 555 0100' }, { number: '+1 555 0101' }] }));
    expect(row.phone).toBe('+1 555 0100');
    expect(toProfileRow(profile()).phone).toBeNull();
  });

  it('shows Active, Provisioned and Contact as plain words, and a tag for what needs attention', () => {
    const statusOf = (status: string) => toProfileRow(profile({ directoryAccounts: [account({ status })] })).status;
    expect(toProfileRow(profile({ directoryAccounts: [] })).status).toEqual({ label: 'Contact' });
    expect(statusOf('ACTIVE')).toEqual({ label: 'Active' });
    expect(statusOf('SUSPENDED')).toEqual({ label: 'Suspended', variant: 'warning' });
    expect(statusOf('PROVISIONED')).toEqual({ label: 'Provisioned' });
    expect(statusOf('ARCHIVED')).toMatchObject({ label: 'ARCHIVED', variant: expect.any(String) });
  });

  it('shows the Deprovisioned mark with its date over any account status', () => {
    const row = toProfileRow(
      profile({ deprovisionedSince: '2026-12-01T10:00:00Z', directoryAccounts: [account({ status: 'SUSPENDED' })] }),
    );
    expect(row.status).toEqual({ label: 'Deprovisioned', variant: 'grey' });
    expect(row.statusTooltip).toMatch(/^Deprovisioned since /);
  });

  it('merges two accounts to the most active status and names each in the tooltip', () => {
    const row = toProfileRow(
      profile({
        directoryAccounts: [
          account({ status: 'SUSPENDED' }),
          account({ id: 'acc-2', status: 'ACTIVE', connection: { name: 'Fabrikam' } }),
        ],
      }),
    );
    expect(row.status).toEqual({ label: 'Active' });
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
  it("shows Left out with the reason and keeps the directory's own status readable, by the directory's name", () => {
    const row = toLeftOutRow({
      id: 'lo-1',
      reason: 'GUEST',
      account: {
        ...account({ id: 'acc-9', source: 'GOOGLE_WORKSPACE', status: 'SUSPENDED' }),
        displayName: 'Guest User',
        email: null,
        customers: [],
      },
    } as unknown as profileRows_leftOut$key);
    expect(row.status).toEqual({ label: 'Left out', variant: 'grey' });
    expect(row.leftOutReason).toBe('Guest');
    expect(row.statusTooltip).toBe('In Google Workspace: Suspended');
    expect(row.href).toBe('/users/details?id=acc-9');
    expect(row.email).toBe('ann@contoso.com');
    expect(row.phone).toBeNull();
    // Move to Users sends the account behind the row, never the row's own `left-out:` id.
    expect(row.leftOutAccount).toEqual({ id: 'acc-9', system: 'GOOGLE_WORKSPACE' });
  });

  it('shows why a profile marked Not a person and an account unlinked by hand are left out', () => {
    const leftOut = (reason: string) =>
      toLeftOutRow({
        id: 'lo-2',
        reason,
        account: { ...account(), displayName: 'Scanner', email: null, customers: [] },
      } as unknown as profileRows_leftOut$key).leftOutReason;
    expect(leftOut('NOT_A_PERSON')).toBe('Not a person');
    expect(leftOut('UNLINKED')).toBe('Unlinked');
  });
});
