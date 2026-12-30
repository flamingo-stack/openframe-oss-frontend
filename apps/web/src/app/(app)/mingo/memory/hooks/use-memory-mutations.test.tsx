import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type MemoryEntry, memoryQueryKeys } from '../api/memory-api';
import { MemoryWriteError } from '../api/memory-write-error';
import { useMemoryMutations } from './use-memory-mutations';

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  forget: vi.fn(),
  restore: vi.fn(),
  remove: vi.fn(),
  toast: vi.fn(),
}));

vi.mock(import('../api/memory-api'), async importOriginal => ({
  ...(await importOriginal()),
  updateMemoryEntry: mocks.update,
  forgetMemoryEntry: mocks.forget,
  restoreMemoryEntry: mocks.restore,
  deleteMemoryEntry: mocks.remove,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast: mocks.toast }) }));

const version = { entryId: 'entry-1', expectedRevisionId: 'revision-1' };
const entry = { id: version.entryId, currentRevision: { id: version.expectedRevisionId } } as MemoryEntry;
const actions = [
  { operation: 'forget', title: 'Forgotten', api: mocks.forget },
  { operation: 'restore', title: 'Restored', api: mocks.restore },
  { operation: 'remove', title: 'Deleted', api: mocks.remove },
] as const;

let client: QueryClient;
let root: ReturnType<typeof createRoot>;

async function mountActions(dialogId?: string) {
  let mutations: ReturnType<typeof useMemoryMutations> | undefined;
  function Probe() {
    mutations = useMemoryMutations(dialogId);
    return null;
  }

  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    );
  });
  if (!mutations) throw new Error('Memory mutations did not mount');
  return mutations;
}

describe('Memory management writes', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    client = new QueryClient();
    root = createRoot(document.createElement('div'));
  });

  afterEach(() => {
    act(() => root.unmount());
    client.clear();
  });

  it.each(actions)('refreshes registered Memory lists after $operation', async ({ operation, title, api }) => {
    const refresh = vi.spyOn(client, 'invalidateQueries');
    const mutations = await mountActions();

    await act(async () => {
      await mutations[operation].mutateAsync(entry);
    });

    expect(api).toHaveBeenCalledWith(version);
    expect(refresh).toHaveBeenCalledWith({ queryKey: memoryQueryKeys.all });
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title, variant: 'success' }));
  });

  it.each(actions)('refreshes stale revisions after a conflict on $operation', async ({ operation, api }) => {
    const refresh = vi.spyOn(client, 'invalidateQueries');
    const failure = new MemoryWriteError('The selected revision is stale.', 'MEMORY_REVISION_CONFLICT');
    api.mockRejectedValueOnce(failure);
    const mutations = await mountActions();

    await act(async () => {
      await expect(mutations[operation].mutateAsync(entry)).rejects.toBe(failure);
    });

    expect(api).toHaveBeenCalledWith(version);
    expect(refresh).toHaveBeenCalledWith({ queryKey: memoryQueryKeys.all });
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        description: expect.stringContaining('latest version'),
        variant: 'destructive',
      }),
    );
  });

  it('sends the dialog only when editing or forgetting a session rule', async () => {
    const dialogId = 'dialog-1';
    const mutations = await mountActions(dialogId);
    const session = { ...entry, scope: { kind: 'SESSION' as const, organizations: [] } };
    const tenant = { ...entry, scope: { kind: 'TENANT' as const, organizations: [] } };
    const content = { text: 'Updated rule', targets: [], scope: { kind: 'SESSION' as const } };

    await act(async () => {
      await mutations.update.mutateAsync({ entry: session, content });
      await mutations.forget.mutateAsync(session);
      await mutations.forget.mutateAsync(tenant);
    });

    expect(mocks.update).toHaveBeenCalledWith({ ...version, dialogId }, content);
    expect(mocks.forget).toHaveBeenNthCalledWith(1, { ...version, dialogId });
    expect(mocks.forget).toHaveBeenNthCalledWith(2, version);
  });
});
