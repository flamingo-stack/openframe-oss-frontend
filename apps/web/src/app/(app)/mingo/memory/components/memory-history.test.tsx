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

  it('shows both conversions alongside the original revision', async () => {
    const convertedAt = '2026-12-23T12:15:00Z';
    const details = {
      actor: { kind: 'TECHNICIAN', user: null },
      recordedAt: '2026-12-23T12:00:00Z',
    };
    api.history.mockResolvedValue({
      revisions: [
        { ...details, id: 'r3', kind: 'RULE', change: 'PROMOTED', text: 'Follow the new guide.' },
        {
          ...details,
          id: 'r2',
          kind: 'NOTE',
          change: 'UPDATED',
          text: 'There is a new guide.',
          validFrom: convertedAt,
        },
        {
          ...details,
          id: 'r1',
          kind: 'RULE',
          change: 'CREATED',
          text: 'Follow the original guide.',
          validTo: convertedAt,
        },
      ],
      pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
    });
    await renderHistory();
    expect(container.textContent).toContain('Now · Made a rule');
    expect(container.textContent).toContain('Made a note');
    expect(container.textContent).toContain('Written as a rule');
    expect(container.textContent).toContain('Follow the original guide.');
  });

  it('waits for the next visible page before describing a conversion between revisions 20 and 21', async () => {
    const when = (revision: number) => new Date(Date.UTC(2026, 11, 23, 12, 45 - revision)).toISOString();
    const details = {
      actor: { kind: 'TECHNICIAN', user: null },
      text: 'Shared wording',
    };
    api.history
      .mockResolvedValueOnce({
        revisions: Array.from({ length: 20 }, (_, i) => ({
          ...details,
          recordedAt: when(i),
          id: 'r' + i,
          kind: 'NOTE',
          change: 'UPDATED',
          validFrom: when(i),
          validTo: i > 0 ? when(i - 1) : null,
        })),
        pageInfo: { hasNextPage: true, endCursor: 'another' },
      })
      .mockResolvedValueOnce({
        revisions: [
          { ...details, id: 'older', kind: 'RULE', change: 'CREATED', recordedAt: when(20), validTo: when(19) },
        ],
        pageInfo: { hasNextPage: false, endCursor: null },
      });
    await renderHistory();
    expect(container.textContent?.match(/Updated ·/g)).toHaveLength(1);
    expect(container.textContent).not.toContain('Made a note');
    expect(api.history).toHaveBeenCalledOnce();
    await act(async () => container.querySelector('button')?.click());
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(container.textContent).toContain('Made a note');
    expect(container.textContent).not.toContain('Updated ·');
  });

  it('keeps the recorded change label if an intervening revision is absent', async () => {
    const details = {
      actor: { kind: 'TECHNICIAN', user: null },
      recordedAt: '2026-12-23T12:40:00Z',
    };
    api.history.mockResolvedValue({
      revisions: [
        {
          ...details,
          id: 'r3',
          kind: 'NOTE',
          change: 'MOVED',
          text: 'Moved to Workspace.',
          validFrom: details.recordedAt,
        },
        { ...details, id: 'r1', kind: 'RULE', change: 'CREATED', text: 'Start here.', validTo: '2026-12-23T12:10:00Z' },
      ],
      pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
    });
    await renderHistory();
    expect(container.textContent).toContain('Moved to another layer');
    expect(container.textContent).not.toContain('Made a note');
  });
});
