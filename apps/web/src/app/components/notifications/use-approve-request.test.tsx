import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APPROVAL_NEEDED_TEXT } from '@/app/components/approvals/approval-approvers';
import type { PermissionGate } from '@/app/hooks/use-permission-gate';
import { apiClient } from '@/lib/api-client';
import { getQueryClient } from '@/lib/query-client';
import { useApproveRequest } from './use-approve-request';

/** Deciding from the drawer, the notifications history and the Needs approval page: from the backend's answer to the toast. */

const { toast, showToast, adminRole } = vi.hoisted(() => ({
  toast: vi.fn(),
  showToast: vi.fn(() => 'toast-1'),
  adminRole: { gate: 'denied' as PermissionGate },
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => ({
  ...(await importOriginal<object>()),
  showToast,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/app/hooks/use-permission-gate', () => ({ useAdminRoleGate: () => adminRole.gate }));

const approvers = [
  { firstName: 'Ann', lastName: 'Lee' },
  { firstName: 'Bo', lastName: 'Chen' },
];
const NAMED = 'Approval needed from Ann Lee or Bo Chen';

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
    showToast.mockClear();
    adminRole.gate = 'denied';
    vi.spyOn(apiClient, 'post').mockImplementation(async (_path, body) => ({
      ok: true,
      status: 200,
      data: (body as { query: string }).query.includes('approvalRequestApprovers')
        ? { data: { approvalRequestApprovers: approvers } }
        : { data: null, errors: [{ message: 'Access denied', extensions: { code: 'FORBIDDEN' } }] },
    }));
  });

  afterEach(() => getQueryClient().clear());

  it('leaves the request pending and says who has to approve it when the role does not allow every action', async () => {
    await expect(decide(true)).resolves.toBe(false);
    expect(showToast).toHaveBeenNthCalledWith(1, {
      title: 'Could not approve',
      description: APPROVAL_NEEDED_TEXT,
      variant: 'warning',
    });
    await vi.waitFor(() =>
      expect(showToast).toHaveBeenNthCalledWith(2, expect.objectContaining({ id: 'toast-1', description: NAMED })),
    );
  });

  it('hands the refusal to the lib’s tile, which says it, and toasts nothing beside it', async () => {
    await expect(decide(true, { fromTile: true })).rejects.toThrow(NAMED);
    expect(toast).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
    await expect(decide(false, { fromTile: true })).resolves.toBe(false);
    expect(toast).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: 'Error' }));
  });

  it('keeps the error for a refused rejection, and with roles off', async () => {
    const error = { title: 'Error', description: 'Access denied', variant: 'destructive' };
    await expect(decide(false)).resolves.toBe(false);
    adminRole.gate = 'allowed';
    await expect(decide(true)).resolves.toBe(false);
    expect(toast.mock.calls).toEqual([[error], [error]]);
    expect(apiClient.post).toHaveBeenCalledTimes(2);
  });

  it('sends the approver of a saved rule to the chat, where its conflicts are checked', async () => {
    const message = 'This Remember preview changed or expired. Refresh the preview before approving.';
    const userErrors = [{ message, code: 'MEMORY_REMEMBER_PREVIEW_STALE' }];
    vi.mocked(apiClient.post).mockResolvedValue({
      ok: true,
      status: 200,
      data: { data: { resolveApprovalRequest: { userErrors } } },
    });
    const description = 'Open the chat to check this rule for conflicts and approve it there.';
    await expect(decide(true, { fromTile: true })).rejects.toThrow(description);
    expect(toast).not.toHaveBeenCalled();
    await expect(decide(true)).resolves.toBe(false);
    expect(toast).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ description }));
  });
});
