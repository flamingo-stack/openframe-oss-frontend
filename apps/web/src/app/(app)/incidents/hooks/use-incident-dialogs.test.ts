import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/lib/api-client';
import { latestIncidentDialogQuery, refreshIncidentDialog } from './use-incident-dialogs';

vi.mock('@/lib/api-client', () => ({ apiClient: { post: vi.fn() } }));
vi.mock('../../mingo/hooks/use-mingo-unified-chat-state', () => ({ ACTIVE_DIALOG_STATUSES: ['ACTIVE'] }));

describe('incident dialog lookup', () => {
  it('only treats a successful empty result as an incident without a chat', async () => {
    const queryClient = new QueryClient();
    const query = latestIncidentDialogQuery('group-123');
    vi.mocked(apiClient.post).mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { data: { dialogs: { edges: [] } } },
    });

    await expect(queryClient.fetchQuery(query)).resolves.toBeNull();
  });

  it('revalidates an empty cached result before opening a fresh draft', async () => {
    const queryClient = new QueryClient();
    const query = latestIncidentDialogQuery('group-123');
    const session = { dialogId: 'dialog-123' };
    vi.mocked(apiClient.post).mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { data: { dialogs: { edges: [{ node: session }] } } },
    });
    queryClient.setQueryData(query.queryKey, null);

    await expect(refreshIncidentDialog(queryClient, 'group-123')).resolves.toEqual(session);
  });

  it('does not turn a failed lookup into permission to open another chat', async () => {
    const queryClient = new QueryClient();
    vi.mocked(apiClient.post).mockResolvedValueOnce({ ok: false, status: 503 });
    const query = latestIncidentDialogQuery('group-123');

    await expect(queryClient.fetchQuery(query)).rejects.toThrow('Could not check for an existing Mingo session');
    expect(queryClient.getQueryData(query.queryKey)).toBeUndefined();
  });
});
