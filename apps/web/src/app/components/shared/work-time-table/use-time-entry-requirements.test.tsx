/**
 * The backend's `TimeEntryAccess` as requirements (RBAC, CU-17tkuw6b73x): the Owner and Admins change any entry, any
 * other role its own with Time entries Manage; what a role may not change is drawn disabled with the reason, never left
 * out, and nothing is disabled before the role is a definite no.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_ROLE_REASON } from '@/lib/access';
import { mount, unmountAll } from '../live-table.fixtures';
import { type TimeEntryRequirements, useTimeEntryRequirements } from './use-time-entry-requirements';

const access = vi.hoisted(() => ({
  role: 'allowed' as 'loading' | 'allowed' | 'denied',
  manage: true,
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAdminRoleGate: () => access.role,
  usePermissionRequirement: () => ({ met: access.manage, reason: 'Needs Manage on Time entries' }),
}));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', () => ({
  useAuthSession: () => ({ me: { user: { id: 'user-me' } } }),
}));

beforeEach(() => {
  access.role = 'allowed';
  access.manage = true;
});

afterEach(unmountAll);

function read(): TimeEntryRequirements {
  let value: TimeEntryRequirements | undefined;
  function Probe() {
    value = useTimeEntryRequirements();
    return null;
  }
  mount(<Probe />);
  if (!value) throw new Error('not read');
  return value;
}

describe('useTimeEntryRequirements', () => {
  it('asks nothing of the Owner and Admins, on anyone’s entry', () => {
    const requirements = read();
    expect(requirements.own).toBeUndefined();
    expect(requirements.entryOf('user-other')).toBeUndefined();
  });

  it('asks nothing while the role is read: never drawn disabled before a definite no', () => {
    access.role = 'loading';
    access.manage = false;
    expect(read().entryOf('user-other')).toBeUndefined();
  });

  it('asks another role for Time entries Manage on its own entries, and for the Owner’s or an Admin’s role on others’', () => {
    access.role = 'denied';
    access.manage = false;
    const requirements = read();
    expect(requirements.own).toEqual({ met: false, reason: 'Needs Manage on Time entries' });
    expect(requirements.entryOf('user-me')).toEqual({ met: false, reason: 'Needs Manage on Time entries' });
    expect(requirements.entryOf('user-other')).toEqual({ met: false, reason: ADMIN_ROLE_REASON });
    expect(requirements.entryOf(null)).toEqual({ met: false, reason: ADMIN_ROLE_REASON });
  });

  it('lets another role with Time entries Manage change its own entries only', () => {
    access.role = 'denied';
    const requirements = read();
    expect(requirements.own?.met).toBe(true);
    expect(requirements.entryOf('user-me')?.met).toBe(true);
    expect(requirements.entryOf('user-other')?.met).toBe(false);
  });

  it('lets only the Owner and Admins pick the employee of an entry, and nobody while the role is read', () => {
    expect(read().forEveryone).toBe(true);
    access.role = 'loading';
    expect(read().forEveryone).toBe(false);
    access.role = 'denied';
    expect(read().forEveryone).toBe(false);
  });
});
