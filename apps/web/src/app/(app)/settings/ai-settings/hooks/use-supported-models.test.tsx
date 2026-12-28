/** The model catalog is asked of the chat backend, which wants View on Mingo (RBAC, CU-17tkuw6b73x), on any page. */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getProviderModelLabel, useSupportedModels } from './use-supported-models';

const mocks = vi.hoisted(() => ({ access: 'shown' as 'loading' | 'shown' | 'hidden', post: vi.fn() }));
vi.mock('@/app/hooks/use-mingo-access', () => ({ useMingoAccess: () => mocks.access }));
vi.mock('@/lib/api-client', () => ({ apiClient: { post: mocks.post } }));

function Model() {
  const { modelsByProvider, isLoading, error } = useSupportedModels();
  return <p>{`${getProviderModelLabel(modelsByProvider, 'ANTHROPIC', 'claude-x')} ${isLoading} ${error}`}</p>;
}

let container: HTMLDivElement;
let root: Root;

async function render() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <Model />
      </QueryClientProvider>,
    );
    await new Promise(resolve => setTimeout(resolve, 5));
  });
  return container.textContent;
}

beforeEach(() => {
  mocks.post.mockReset().mockResolvedValue({
    ok: true,
    data: {
      data: {
        supportedAiModels: [{ provider: 'ANTHROPIC', models: [{ modelName: 'claude-x', displayName: 'Claude X' }] }],
      },
    },
  });
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

describe('useSupportedModels', () => {
  it('names a stored model as the catalog does', async () => {
    mocks.access = 'shown';
    await render();
    await act(() => vi.waitFor(() => expect(container.textContent).toBe('Claude X false null')));
    expect(mocks.post).toHaveBeenCalledOnce();
  });

  it('asks nothing without Mingo: the model shows its own name, no wait and no error', async () => {
    mocks.access = 'hidden';
    expect(await render()).toBe('claude-x false null');
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it('asks nothing before the access is known, and still waits for the catalog', async () => {
    mocks.access = 'loading';
    expect(await render()).toBe('claude-x true null');
    expect(mocks.post).not.toHaveBeenCalled();
  });
});
