import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import {
  type DialogModelState,
  dialogModelQueryKey,
  fetchDialogModel,
} from '@/app/(app)/mingo/models/dialog-model-api';
import { useUpdateAdminAiConfig } from './use-agent-ai-config';

const { post } = vi.hoisted(() => ({ post: vi.fn() }));

vi.mock('@/lib/api-client', () => ({ apiClient: { post } }));

const previous: DialogModelState = {
  model: null,
  effectiveModel: { provider: 'ANTHROPIC', modelName: 'claude-test', displayName: 'Test Claude' },
  modelTokenBudget: 64_000,
};
const updated: DialogModelState = {
  model: null,
  effectiveModel: { provider: 'OPENAI', modelName: 'gpt-test', displayName: 'Test GPT' },
  modelTokenBudget: 120_000,
};

function dialogResponse(dialog: DialogModelState) {
  return { ok: true, data: { data: { dialog } } };
}

it('refreshes the saved chat model and budget after saving the tenant default, even during its initial read', async ({
  onTestFinished,
}) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const outstanding = Promise.withResolvers<ReturnType<typeof dialogResponse>>();
  const dialogId = 'inheriting-chat';
  const queryKey = dialogModelQueryKey(dialogId);
  let firstRead = true;
  let saved = false;
  post.mockImplementation(async (_path: string, { query }: { query: string }) => {
    if (query.includes('query GetDialogModel')) {
      if (firstRead) {
        firstRead = false;
        return outstanding.promise;
      }
      return dialogResponse(saved ? updated : previous);
    }
    if (query.includes('mutation UpdateAdminAiConfig')) {
      saved = true;
      return {
        ok: true,
        data: {
          data: {
            updateAdminAiConfig: {
              aiConfig: {
                id: 'mongo-settings',
                agentType: 'ADMIN',
                llmProvider: 'OPENAI',
                providerModel: 'gpt-test',
                answerStyle: 'STANDARD',
                customPrompt: null,
                quickActionsIsDefault: true,
                quickActions: [],
                createdAt: '2026-11-17T12:00:00Z',
                updatedAt: '2026-12-01T22:00:00Z',
              },
              userErrors: [],
            },
          },
        },
      };
    }
    throw new Error('Unexpected request');
  });
  const observer = new QueryObserver(client, { queryKey, queryFn: () => fetchDialogModel(dialogId) });
  const unsubscribe = observer.subscribe(() => undefined);
  const root = createRoot(document.createElement('div'));
  let update: ReturnType<typeof useUpdateAdminAiConfig>['update'] | undefined;

  function Probe() {
    update = useUpdateAdminAiConfig().update;
    return null;
  }

  onTestFinished(() => {
    outstanding.resolve(dialogResponse(previous));
    unsubscribe();
    act(() => root.unmount());
    client.clear();
    post.mockReset();
  });

  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    ),
  );
  expect(observer.getCurrentResult().fetchStatus).toBe('fetching');
  expect(update).toBeDefined();
  await act(async () => {
    await update?.({ llmProvider: 'OPENAI', providerModel: 'gpt-test' });
    await vi.waitFor(() => expect(client.getQueryData(queryKey)).toEqual(updated));
  });

  await act(async () => {
    outstanding.resolve(dialogResponse(previous));
  });
  expect(client.getQueryData(queryKey)).toEqual(updated);
});
