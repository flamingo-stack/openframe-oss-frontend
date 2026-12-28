/**
 * An employee's Add Work Time (RBAC, the backend's `TimeEntryAccess`): open to the Owner and Admins for anyone, to the
 * employee themself with Time entries Manage; anyone else sees it drawn disabled with the reason, never hidden.
 */
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { ADMIN_ROLE_REASON } from '@/lib/access';
import { EmployeeWorkTime } from './employee-work-time';

const access = vi.hoisted(() => ({
  role: 'allowed' as 'loading' | 'allowed' | 'denied',
  manage: true,
  self: 'user-me',
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAdminRoleGate: () => access.role,
  usePermissionRequirement: () => ({ met: access.manage, reason: 'Needs Manage on Time entries' }),
}));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', () => ({
  useAuthSession: () => ({ me: { user: { id: access.self } } }),
}));
vi.mock('@/app/components/shared/work-time-table', () => ({ WorkTimeTable: () => null }));
// The tooltip opens only on hover: the box around the control carries the reason it would show.
vi.mock('@/app/components/access/requirement-tooltip', async importOriginal => ({
  ...(await importOriginal<object>()),
  RequirementTooltip: ({ requires, children }: { requires?: { met: boolean; reason: string }; children: ReactNode }) =>
    requires && !requires.met ? <span data-reason={requires.reason}>{children}</span> : children,
}));

beforeEach(() => {
  access.role = 'allowed';
  access.manage = true;
});

afterEach(unmountAll);

function addButton(userId: string) {
  const { container } = mount(<EmployeeWorkTime userId={userId} />);
  const button = Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Add Work Time');
  if (!button) throw new Error('no Add Work Time');
  return { button, reason: container.querySelector('[data-reason]')?.getAttribute('data-reason') ?? null };
}

describe('EmployeeWorkTime: Add Work Time', () => {
  it('acts for the Owner and Admins, on anyone', () => {
    const { button, reason } = addButton('user-other');
    expect(button.disabled).toBe(false);
    expect(reason).toBeNull();
  });

  it('acts while the role is read: never drawn disabled before a definite no', () => {
    access.role = 'loading';
    expect(addButton('user-other').button.disabled).toBe(false);
  });

  it("another role on someone else's page: disabled, the reason is the role's", () => {
    access.role = 'denied';
    const { button, reason } = addButton('user-other');
    expect(button.disabled).toBe(true);
    expect(reason).toBe(ADMIN_ROLE_REASON);
  });

  it('another role on their own page: acts with Time entries Manage', () => {
    access.role = 'denied';
    expect(addButton('user-me').button.disabled).toBe(false);
  });

  it('another role on their own page without Time entries Manage: disabled', () => {
    access.role = 'denied';
    access.manage = false;
    const { button, reason } = addButton('user-me');
    expect(button.disabled).toBe(true);
    expect(reason).toBe('Needs Manage on Time entries');
  });
});
