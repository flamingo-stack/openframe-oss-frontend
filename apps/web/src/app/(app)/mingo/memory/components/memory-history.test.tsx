import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryHistory } from './memory-history';

const api = vi.hoisted(() => ({ history: vi.fn() }));

vi.mock(import('../api/memory-api'), async importOriginal => ({
  ...(await importOriginal()),
  fetchMemoryHistory: api.history,
}));

let container: HTMLDivElement;
let root: Root;

async function renderHistory() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <MemoryHistory entryId="entry-1" enabled />
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  api.history.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('MemoryHistory', () => {
  it('says the fact is gone when the server finds no entry, not that it has no changes', async () => {
    // A link to a fact deleted since ("Saved to Memory", an applied rule): `node` answers null.
    api.history.mockResolvedValue(null);
    await renderHistory();
    expect(container.textContent).toContain('This fact was deleted, or it is not shared with you.');
    expect(container.textContent).not.toContain('No changes yet.');
  });

  it('keeps "No changes yet." for an entry that has no revisions', async () => {
    api.history.mockResolvedValue({
      revisions: [],
      pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
    });
    await renderHistory();
    expect(container.textContent).toContain('No changes yet.');
  });
});
