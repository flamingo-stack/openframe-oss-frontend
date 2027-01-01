/* oxlint-disable no-unsafe-optional-chaining -- `(value?.field as Type).other` throws when `value` is missing, and in
 * a test that is the failure it should be. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { asInstant } from '@/lib/graphql-scalars';
import type { MemoryScopeKind } from '../api/memory-api';
import { fetchChatMemoryContext, memoryChatQueryKeys, setChatRuleExcluded } from '../api/memory-chat-api';
import { ChatMemoryStrip } from './chat-memory-strip';

vi.mock(import('../api/memory-chat-api'), async importOriginal => ({
  ...(await importOriginal()),
  fetchChatMemoryContext: vi.fn(),
  setChatRuleExcluded: vi.fn(),
}));
/** The permissions the role lacks (RBAC): none unless a test takes one away. */
const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
vi.mock('./keep-session-memory-dialog', () => ({
  KeepSessionMemoryDialog: ({ entry }: { entry: { id: string } }) => <div role="dialog">Keep {entry.id}</div>,
}));

it('keeps the newer exclusion when a refetch returns an older context and opens Keep', async () => {
  const rule = {
    entry: {
      id: 'rule-1',
      text: 'Use the stable release',
      scope: { kind: 'TENANT' as const, organizations: [] },
      author: { kind: 'TECHNICIAN' as const, user: { id: 'u-1', firstName: 'Anna', lastName: 'Smith' } },
      updatedAt: asInstant('2026-12-01T10:00:00Z'),
    },
    tokenEstimate: 5,
  };
  const initial = {
    version: 1,
    activeRules: [rule],
    excludedRules: [],
    excludedSessionNoteIds: [],
    sessionEntries: [
      {
        id: 'note-1',
        currentRevision: { id: 'note-r1' },
        kind: 'NOTE' as const,
        text: 'Alice is out Wednesday',
        createdAt: asInstant('2026-12-02T10:00:00Z'),
        savedCopy: null,
      },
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
    const workspace = () => container.querySelector('[aria-label="Workspace rules"]')?.textContent ?? '';
    expect(workspace()).toContain(rule.entry.text);
    expect(workspace()).toContain('Anna Smith');
    expect(workspace()).toContain('~5 tokens');
    await click('Turn Off');
    expect(setChatRuleExcluded).toHaveBeenCalledWith({ dialogId: 'dialog-1', entryId: rule.entry.id, excluded: true });
    expect(workspace()).toContain('Off in this chat');
    expect(workspace()).toContain('Turn On');
    const included = { ...initial, version: 3 };
    vi.mocked(setChatRuleExcluded).mockResolvedValueOnce(included);
    await click('Turn On');
    expect(setChatRuleExcluded).toHaveBeenLastCalledWith({
      dialogId: 'dialog-1',
      entryId: rule.entry.id,
      excluded: false,
    });
    expect(workspace()).toContain('Turn Off');
    expect(workspace()).not.toContain('Off in this chat');
    await click('Keep');
    expect(container.querySelector('[role="dialog"]')?.textContent).toBe('Keep note-1');

    // A failed background read hides the section, not the dialog open over it.
    vi.mocked(fetchChatMemoryContext).mockRejectedValue(new Error('offline'));
    await act(async () => client.refetchQueries());
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(container.querySelector('section')).toBeNull();
    expect(container.querySelector('[role="dialog"]')?.textContent).toBe('Keep note-1');
  } finally {
    act(() => root.unmount());
    container.remove();
    client.clear();
  }
});

it('draws a rule kept for this chat only once, with Keep beside Turn Off', async () => {
  const sessionRule = {
    entry: {
      id: 'session-1',
      text: 'Answer in bullet points',
      scope: { kind: 'SESSION' as const, organizations: [] },
      author: { kind: 'TECHNICIAN' as const, user: { id: 'u-1', firstName: 'Anna', lastName: 'Smith' } },
      updatedAt: asInstant('2026-12-16T15:05:00Z'),
    },
    tokenEstimate: 7,
  };
  vi.mocked(fetchChatMemoryContext).mockResolvedValue({
    version: 3,
    activeRules: [sessionRule],
    excludedRules: [],
    excludedSessionNoteIds: [],
    sessionEntries: [
      {
        id: 'session-1',
        currentRevision: { id: 'session-r1' },
        kind: 'RULE' as const,
        text: 'Answer in bullet points',
        createdAt: asInstant('2026-12-16T15:05:00Z'),
        savedCopy: null,
      },
    ],
    organizations: [],
    totalEstimatedTokens: 7,
    maxTokens: 2000,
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
    const toggle = Array.from(container.querySelectorAll('button')).find(b =>
      b.textContent?.includes('Memory in this'),
    );
    await act(async () => toggle?.click());
    const list = container.querySelector('[aria-label="This chat rules"]');
    expect(list?.querySelectorAll('li')).toHaveLength(1);
    const buttons = Array.from(list?.querySelectorAll('button') ?? []).map(b => b.textContent);
    expect(buttons).toEqual(['Keep', 'Turn Off']);
    await act(async () => (list?.querySelector('button') as HTMLButtonElement | null)?.click());
    expect(container.querySelector('[role="dialog"]')?.textContent).toBe('Keep session-1');
  } finally {
    act(() => root.unmount());
    container.remove();
    client.clear();
  }
});

it('draws Keep disabled with the reason without Manage on Mingo', async () => {
  denied.add('MINGO_MANAGE');
  vi.mocked(fetchChatMemoryContext).mockResolvedValue({
    version: 3,
    activeRules: [],
    excludedRules: [],
    excludedSessionNoteIds: [],
    sessionEntries: [
      {
        id: 'note-1',
        currentRevision: { id: 'note-r1' },
        kind: 'NOTE' as const,
        text: 'Alice is out Wednesday',
        createdAt: asInstant('2026-12-02T10:00:00Z'),
        savedCopy: null,
      },
    ],
    organizations: [],
    totalEstimatedTokens: 0,
    maxTokens: 2000,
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
    const toggle = Array.from(container.querySelectorAll('button')).find(b =>
      b.textContent?.includes('Memory in this'),
    );
    await act(async () => toggle?.click());
    const keep = Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Keep');
    expect(keep?.disabled).toBe(true);
    await act(async () => keep?.click());
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    act(() => (keep?.parentElement as HTMLElement).focus());
    expect(document.body.textContent).toContain('Needs MINGO_MANAGE');
  } finally {
    denied.clear();
    act(() => root.unmount());
    container.remove();
    client.clear();
  }
});

it('draws Turn Off disabled with the reason without Manage on Mingo, and sends nothing', async () => {
  denied.add('MINGO_MANAGE');
  vi.mocked(setChatRuleExcluded).mockClear();
  vi.mocked(fetchChatMemoryContext).mockResolvedValue({
    version: 4,
    activeRules: [
      {
        entry: {
          id: 'rule-1',
          text: 'Use the stable release',
          scope: { kind: 'TENANT' as const, organizations: [] },
          author: { kind: 'TECHNICIAN' as const, user: { id: 'u-1', firstName: 'Anna', lastName: 'Smith' } },
          updatedAt: asInstant('2026-12-01T10:00:00Z'),
        },
        tokenEstimate: 5,
      },
    ],
    excludedRules: [],
    excludedSessionNoteIds: [],
    sessionEntries: [],
    organizations: [],
    totalEstimatedTokens: 5,
    maxTokens: 2000,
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
    const toggle = Array.from(container.querySelectorAll('button')).find(b =>
      b.textContent?.includes('Memory in this'),
    );
    await act(async () => toggle?.click());
    const turnOff = Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Turn Off');
    expect(turnOff?.disabled).toBe(true);
    await act(async () => turnOff?.click());
    expect(setChatRuleExcluded).not.toHaveBeenCalled();
    act(() => (turnOff?.parentElement as HTMLElement).focus());
    expect(document.body.textContent).toContain('Needs MINGO_MANAGE');
  } finally {
    denied.clear();
    act(() => root.unmount());
    container.remove();
    client.clear();
  }
});

it('shows "Saved to Memory" with a link to the kept copy instead of Keep, as the backend reports it', async () => {
  vi.mocked(fetchChatMemoryContext).mockResolvedValue({
    version: 4,
    activeRules: [],
    excludedRules: [],
    excludedSessionNoteIds: [],
    sessionEntries: [
      {
        id: 'note-1',
        currentRevision: { id: 'note-r1' },
        kind: 'NOTE' as const,
        text: 'Alice is out Wednesday',
        createdAt: asInstant('2026-12-02T10:00:00Z'),
        savedCopy: { id: 'kept-1', kind: 'RULE' as const },
      },
    ],
    organizations: [],
    totalEstimatedTokens: 0,
    maxTokens: 2000,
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
    const toggle = Array.from(container.querySelectorAll('button')).find(b =>
      b.textContent?.includes('Memory in this'),
    );
    await act(async () => toggle?.click());
    const list = container.querySelector('[aria-label="This chat rules"]');
    expect(list?.textContent).not.toContain('Keep');
    const link = Array.from(list?.querySelectorAll('a') ?? []).find(a => a.textContent === 'Saved to Memory');
    // The copy was kept as a rule: the link opens it on the Rules tab, whatever the session entry was.
    expect(link?.getAttribute('href')).toBe('/mingo/memory?tab=rules&entry=kept-1');
  } finally {
    act(() => root.unmount());
    container.remove();
    client.clear();
  }
});

it('draws nothing while a chat is read, unless a rule already known reaches every chat', async () => {
  const context = (kind: MemoryScopeKind) => ({
    version: 1,
    activeRules: [
      {
        entry: {
          id: 'rule-1',
          text: 'Use the stable release',
          scope: { kind, organizations: [] },
          author: { kind: 'TECHNICIAN' as const, user: { id: 'u-1', firstName: 'Anna', lastName: 'Smith' } },
          updatedAt: asInstant('2026-12-01T10:00:00Z'),
        },
        tokenEstimate: 5,
      },
    ],
    excludedRules: [],
    excludedSessionNoteIds: [],
    sessionEntries: [],
    organizations: [],
    totalEstimatedTokens: 5,
    maxTokens: 2000,
  });
  vi.mocked(fetchChatMemoryContext).mockReturnValue(new Promise(() => {}));
  const open = (known: ReturnType<typeof context> | null) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    if (known) client.setQueryData(memoryChatQueryKeys.context('another-chat'), known);
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() =>
      root.render(
        <QueryClientProvider client={client}>
          <ChatMemoryStrip dialogId="new-chat" />
        </QueryClientProvider>,
      ),
    );
    return {
      client,
      hasBar: () => container.querySelector('[aria-hidden]') !== null,
      close: () => {
        act(() => root.unmount());
        client.clear();
      },
    };
  };
  const barWith = (known: ReturnType<typeof context> | null) => {
    const chat = open(known);
    const bar = chat.hasBar();
    chat.close();
    return bar;
  };
  expect(barWith(null)).toBe(false);
  expect(barWith(context('SESSION'))).toBe(false);
  expect(barWith(context('CUSTOMER'))).toBe(false);
  expect(barWith(context('TENANT'))).toBe(true);
  expect(barWith(context('PERSONAL'))).toBe(true);

  // Another chat's memory lands while this one is still read: the line is held from then on.
  const chat = open(null);
  expect(chat.hasBar()).toBe(false);
  await act(async () => {
    chat.client.setQueryData(memoryChatQueryKeys.context('another-chat'), context('TENANT'));
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  expect(chat.hasBar()).toBe(true);
  chat.close();
});
