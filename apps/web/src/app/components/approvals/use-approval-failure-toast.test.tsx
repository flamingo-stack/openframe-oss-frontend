import { MingoUserError } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PermissionGate } from '@/app/hooks/use-permission-gate';
import { APPROVAL_NEEDED_TEXT, useApprovalFailureToast } from './use-approval-failure-toast';

const { adminRole } = vi.hoisted(() => ({ adminRole: { gate: 'denied' as PermissionGate } }));
vi.mock('@/app/hooks/use-permission-gate', () => ({ useAdminRoleGate: () => adminRole.gate }));

const refusal = (extra: object = {}) => Object.assign(new Error('Access denied'), { code: 'FORBIDDEN', ...extra });
const needed = { title: 'Could not approve', description: APPROVAL_NEEDED_TEXT, variant: 'warning' };

function toastOf(error: unknown, approve = true) {
  let made: ReturnType<ReturnType<typeof useApprovalFailureToast>> | undefined;
  function Probe() {
    made = useApprovalFailureToast()({
      approve,
      error,
      title: 'Approval Failed',
      fallback: 'Unable to resolve request',
    });
    return null;
  }
  renderToString(<Probe />);
  return made;
}

describe('useApprovalFailureToast', () => {
  beforeEach(() => {
    adminRole.gate = 'denied';
  });

  it('says who has to approve what the role does not allow in full, and calls it no error', () => {
    expect(toastOf(refusal())).toEqual(needed);
  });

  it.each(['allowed', 'loading'] as const)(
    'keeps the backend’s words for the Owner, Admins and roles off (gate %s)',
    gate => {
      adminRole.gate = gate;
      expect(toastOf(refusal())).toEqual({
        title: 'Approval Failed',
        description: 'Access denied',
        variant: 'destructive',
      });
    },
  );

  it.each([
    ['a rejection', refusal(), false],
    ['a refusal that names a permission', refusal({ permission: 'MINGO_VIEW' }), true],
    ['a user error, whatever its code', new MingoUserError([{ message: 'Access denied', code: 'FORBIDDEN' }]), true],
    ['another failure', Object.assign(new Error('Access denied'), { code: 'INTERNAL_ERROR' }), true],
  ] as const)('keeps the error’s own words for %s', (_case, error, approve) => {
    expect(toastOf(error, approve)).toMatchObject({ description: 'Access denied', variant: 'destructive' });
  });

  it('falls back to the surface’s words when the failure is no error', () => {
    expect(toastOf('boom')).toMatchObject({ description: 'Unable to resolve request', variant: 'destructive' });
  });
});
