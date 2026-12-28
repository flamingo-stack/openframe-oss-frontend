import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { APPROVAL_NEEDED_TEXT } from '@/app/components/approvals/use-approval-failure-toast';
import type { PermissionGate } from '@/app/hooks/use-permission-gate';
import { apiClient } from '@/lib/api-client';
import { useApproveRequest } from './use-approve-request';

/** Deciding from the drawer, the notifications history and the Needs approval page: from the backend's answer to the toast. */

const { toast, adminRole } = vi.hoisted(() => ({ toast: vi.fn(), adminRole: { gate: 'denied' as PermissionGate } }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/app/hooks/use-permission-gate', () => ({ useAdminRoleGate: () => adminRole.gate }));

function decide(approve: boolean, options?: Parameters<typeof useApproveRequest>[0]): Promise<boolean> {
  let request: ReturnType<typeof useApproveRequest> | undefined;
  function Probe() {
    request = useApproveRequest(options);
    return null;
  }
  renderToString(<Probe />);
  if (!request) throw new Error('the hook was not read');
  return request('request-1', approve);
}

describe('useApproveRequest', () => {
  beforeEach(() => {
    toast.mockClear();
    adminRole.gate = 'denied';
    vi.spyOn(apiClient, 'post').mockResolvedValue({
      ok: true,
      status: 200,
      data: { data: null, errors: [{ message: 'Access denied', extensions: { code: 'FORBIDDEN' } }] },
    });
  });

  it('leaves the request pending and says who has to approve it when the role does not allow every action', async () => {
    await expect(decide(true)).resolves.toBe(false);
    expect(toast).toHaveBeenCalledExactlyOnceWith({
      title: 'Could not approve',
      description: APPROVAL_NEEDED_TEXT,
      variant: 'warning',
    });
  });

  it('hands the refusal to the lib’s tile, which says it, and toasts nothing beside it', async () => {
    await expect(decide(true, { fromTile: true })).rejects.toThrow(APPROVAL_NEEDED_TEXT);
    expect(toast).not.toHaveBeenCalled();
    await expect(decide(false, { fromTile: true })).resolves.toBe(false);
    expect(toast).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: 'Error' }));
  });

  it('keeps the error for a refused rejection, and with roles off', async () => {
    const error = { title: 'Error', description: 'Access denied', variant: 'destructive' };
    await expect(decide(false)).resolves.toBe(false);
    adminRole.gate = 'allowed';
    await expect(decide(true)).resolves.toBe(false);
    expect(toast.mock.calls).toEqual([[error], [error]]);
  });
});
