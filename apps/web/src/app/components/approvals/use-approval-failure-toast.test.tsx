import { MingoUserError } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PermissionGate } from '@/app/hooks/use-permission-gate';
import { apiClient } from '@/lib/api-client';
import { getQueryClient } from '@/lib/query-client';
import { APPROVAL_NEEDED_TEXT } from './approval-approvers';
import { useApprovalFailureToast } from './use-approval-failure-toast';

const { adminRole, toast, showToast } = vi.hoisted(() => ({
  adminRole: { gate: 'denied' as PermissionGate },
  toast: vi.fn(),
  showToast: vi.fn(() => 'toast-1'),
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({ useAdminRoleGate: () => adminRole.gate }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast }) }));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<object>()),
  showToast,
}));

const refusal = (extra: object = {}) =>
  Object.assign(new Error('Access denied'), { code: 'FORBIDDEN', approvalRequestId: 'request-1', ...extra });
const needed = { title: 'Could not approve', description: APPROVAL_NEEDED_TEXT, variant: 'warning', duration: 5000 };
const post = vi.spyOn(apiClient, 'post');

function fail(error: unknown, approve = true) {
  function Probe() {
    useApprovalFailureToast()({
      approve,
      error,
      title: 'Approval Failed',
      fallback: 'Unable to resolve request',
      duration: 5000,
    });
    return null;
  }
  renderToString(<Probe />);
}

describe('useApprovalFailureToast', () => {
  beforeEach(() => {
    adminRole.gate = 'denied';
    toast.mockClear();
    showToast.mockClear();
    post.mockReset().mockResolvedValue({
      ok: true,
      status: 200,
      data: { data: { approvalRequestApprovers: [{ firstName: 'Ann', lastName: 'Lee' }] } },
    });
  });

  afterEach(() => getQueryClient().clear());

  it('says at once that someone else has to approve, then names them in the same toast', async () => {
    fail(refusal());
    expect(showToast).toHaveBeenCalledExactlyOnceWith(needed);

    await vi.waitFor(() => expect(showToast).toHaveBeenCalledTimes(2));
    expect(showToast).toHaveBeenLastCalledWith({
      ...needed,
      id: 'toast-1',
      description: 'Approval needed from Ann Lee',
      duration: 10_000,
    });
    expect(toast).not.toHaveBeenCalled();
  });

  it('leaves the toast as it is when nobody can be named', async () => {
    post.mockResolvedValue({ ok: true, status: 200, data: { data: { approvalRequestApprovers: [] } } });
    fail(refusal());
    await vi.waitFor(() => expect(getQueryClient().isFetching()).toBe(0));
    await Promise.resolve();
    expect(post).toHaveBeenCalledOnce();
    expect(showToast).toHaveBeenCalledExactlyOnceWith(needed);
  });

  it.each(['allowed', 'loading'] as const)(
    'keeps the backend’s words for the Owner, Admins and roles off, and asks for no names (gate %s)',
    gate => {
      adminRole.gate = gate;
      fail(refusal());
      expect(toast).toHaveBeenCalledExactlyOnceWith({
        title: 'Approval Failed',
        description: 'Access denied',
        variant: 'destructive',
        duration: 5000,
      });
      expect(showToast).not.toHaveBeenCalled();
      expect(post).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['a rejection', refusal(), false],
    ['a refusal that names a permission', refusal({ permission: 'MINGO_VIEW' }), true],
    ['a user error, whatever its code', new MingoUserError([{ message: 'Access denied', code: 'FORBIDDEN' }]), true],
    ['another failure', Object.assign(new Error('Access denied'), { code: 'INTERNAL_ERROR' }), true],
  ] as const)('keeps the error’s own words for %s', (_case, error, approve) => {
    fail(error, approve);
    expect(toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ description: 'Access denied', variant: 'destructive' }),
    );
    expect(post).not.toHaveBeenCalled();
  });

  it('falls back to the surface’s words when the failure is no error', () => {
    fail('boom');
    expect(toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ description: 'Unable to resolve request', variant: 'destructive' }),
    );
  });
});
