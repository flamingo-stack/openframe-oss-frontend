import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { fetchChatMemoryContext, setChatRuleExcluded } from '../api/memory-chat-api';
import { ChatMemoryStrip } from './chat-memory-strip';

vi.mock(import('../api/memory-chat-api'), async importOriginal => ({
  ...(await importOriginal()),
  fetchChatMemoryContext: vi.fn(),
  setChatRuleExcluded: vi.fn(),
}));
vi.mock('../hooks/use-memory-customer-names', () => ({ useMemoryCustomerNames: () => new Map() }));
vi.mock('./keep-session-memory-dialog', () => ({
  KeepSessionMemoryDialog: ({ entry }: { entry: { id: string } }) => <div role="dialog">Keep {entry.id}</div>,
}));

it('keeps the newer exclusion when a refetch returns an older context and opens Keep', async () => {
  const rule = {
    entry: {
      id: 'rule-1',
      text: 'Use the stable release',
      scope: { kind: 'TENANT' as const, organizations: [] },
    },
    tokenEstimate: 5,
  };
  const initial = {
    version: 1,
    activeRules: [rule],
    excludedRules: [],
    sessionEntries: [
      { id: 'note-1', currentRevision: { id: 'note-r1' }, kind: 'NOTE' as const, text: 'Alice is out Wednesday' },
    ],
    organizations: [],
    totalEstimatedTokens: 5,
    maxTokens: 2000,
  };
  const excluded = { ...initial, version: 2, activeRules: [], excludedRules: [rule], totalEstimatedTokens: 0 };
  vi.mocked(fetchChatMemoryContext).mockResolvedValue(initial);
  vi.mocked(setChatRuleExcluded).mockImplementation(async () => {
    return excluded;
  });

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <ChatMemoryStrip dialogId="dialog-1" />
        </QueryClientProvider>,
      );
    });
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    const click = async (label: string) => {
      const button = Array.from(container.querySelectorAll('button')).find(node => node.textContent?.includes(label));
      expect(button).toBeDefined();
      await act(async () => button?.click());
      await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 0));
      });
    };
    await click('Memory in this chat');
    expect(container.querySelector('[aria-label="Active rules"]')?.textContent).toContain(rule.entry.text);
    await click('Exclude');
    expect(setChatRuleExcluded).toHaveBeenCalledWith({ dialogId: 'dialog-1', entryId: rule.entry.id, excluded: true });
    expect(container.querySelector('[aria-label="Excluded rules"]')?.textContent).toContain(rule.entry.text);
    await click('Keep');
    expect(container.querySelector('[role="dialog"]')?.textContent).toBe('Keep note-1');
  } finally {
    act(() => root.unmount());
    container.remove();
    client.clear();
  }
});
