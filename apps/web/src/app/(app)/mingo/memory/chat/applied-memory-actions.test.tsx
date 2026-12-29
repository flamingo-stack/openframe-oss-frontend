import type { ActionsMenuDropdownProps } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openMingoDialog } from '@/app/components/notifications/open-mingo-dialog';
import { asInstant } from '@/lib/graphql-scalars';
import { toGlobalId } from '@/lib/relay-id';
import { fetchMemoryEntry, type MemoryEntry, memoryQueryKeys } from '../api/memory-api';
import {
  type ChatMemoryContext,
  fetchChatMemoryContext,
  resolveManageMemoryHref,
  type SessionMemoryEntry,
  setChatSessionNoteExcluded,
} from '../api/memory-chat-api';
import { AppliedRuleActions } from './applied-rule-actions';
import { AppliedSessionNoteActions } from './applied-session-note-actions';

const access = vi.hoisted(() => ({ manage: true }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: () => ({ met: access.manage, reason: 'Needs Manage on Mingo' }),
}));
vi.mock('@/app/components/notifications/open-mingo-dialog', () => ({ openMingoDialog: vi.fn() }));
vi.mock(import('../api/memory-api'), async original => ({
  ...(await original()),
  fetchMemoryEntry: vi.fn(),
}));
vi.mock(import('../api/memory-chat-api'), async original => ({
  ...(await original()),
  fetchChatMemoryContext: vi.fn(),
  resolveManageMemoryHref: vi.fn(),
  setChatSessionNoteExcluded: vi.fn(),
}));
vi.mock('../components/memory-fact-modal', () => ({
  MemoryFactModal: ({ entry, isOpen }: { entry: MemoryEntry; isOpen: boolean }) =>
    isOpen && <p role="dialog">Edit {entry.currentRevision.id}</p>,
}));
vi.mock('../components/memory-removal-dialog', () => ({
  FORGET_DESCRIPTION: 'Forget',
  MemoryRemovalDialog: ({ entry, isOpen, choice }: { entry: MemoryEntry; isOpen: boolean; choice: string }) =>
    isOpen && (
      <p role="dialog">
        {choice === 'forget' ? 'Forget' : 'Delete'} {entry.currentRevision.id}
      </p>
    ),
}));
vi.mock('./keep-session-memory-dialog', () => ({
  KeepSessionMemoryDialog: ({ entry }: { entry: SessionMemoryEntry }) => (
    <p role="dialog">Keep {entry.currentRevision.id}</p>
  ),
}));
vi.mock(import('@flamingo-stack/openframe-frontend-core/components/ui'), async original => ({
  ...(await original()),
  ActionsMenuDropdown: ({ open, onOpenChange, triggerAriaLabel, groups }: ActionsMenuDropdownProps) => (
    <>
      <button type="button" onClick={() => onOpenChange?.(true)}>
        {triggerAriaLabel}
      </button>
      {open &&
        groups.flatMap(({ items }) =>
          items.map(item => (
            <button
              type="button"
              key={item.id}
              disabled={item.requires?.met === false}
              onClick={() => {
                onOpenChange?.(false);
                item.onClick?.();
              }}
            >
              {item.label}
            </button>
          )),
        )}
    </>
  ),
}));

const NOW = asInstant('2026-12-01T10:00:00Z');
const RULE: MemoryEntry = {
  id: 'rule-1',
  currentRevision: { id: 'current-rule-revision' },
  kind: 'RULE',
  status: 'ACTIVE',
  text: 'Use the stable release.',
  scope: { kind: 'TENANT', organizations: [] },
  targets: [],
  author: { kind: 'TECHNICIAN', user: null },
  source: { dialog: { id: 'source-dialog', title: 'Source' }, quote: null, recordedAt: NOW, contributor: null },
  candidate: null,
  tokenEstimate: 5,
  createdAt: NOW,
  updatedAt: NOW,
  expiresAt: null,
  lastRecalledAt: null,
  allowedActions: ['EDIT', 'FORGET', 'DELETE'],
};
const NOTE: SessionMemoryEntry = {
  id: 'note-1',
  currentRevision: { id: 'current-note-revision' },
  kind: 'NOTE',
  text: 'Alice is out Wednesday.',
  createdAt: NOW,
  savedCopy: null,
};
const CONTEXT: ChatMemoryContext = {
  version: 1,
  activeRules: [],
  excludedRules: [],
  sessionEntries: [NOTE],
  excludedSessionNoteIds: [],
  organizations: [],
  totalEstimatedTokens: 0,
  maxTokens: 2000,
};

const navigate = vi.fn();
let container: HTMLDivElement;
let client: QueryClient;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.resetAllMocks();
  access.manage = true;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
});

async function settle() {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
  });
}

async function render(element: ReactNode) {
  await act(async () => root.render(<QueryClientProvider client={client}>{element}</QueryClientProvider>));
  await settle();
}

function button(label: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll('button')].find(item => item.textContent?.trim() === label);
}

async function click(label: string) {
  const action = button(label);
  expect(action).toBeDefined();
  await act(async () => action?.click());
  await settle();
}

it('does not expose a clickable row under the pointer while refreshing the current rule', async () => {
  let finish!: (value: MemoryEntry) => void;
  vi.mocked(fetchMemoryEntry).mockReturnValue(
    new Promise(resolve => {
      finish = resolve;
    }),
  );
  await render(<AppliedRuleActions entryId={RULE.id} dialogId="dialog-1" navigate={navigate} />);
  await click('Rule actions');
  expect(button('Manage Memory')).toBeUndefined();
  expect(button('Edit')).toBeUndefined();
  await act(async () => finish(RULE));
  await settle();
  expect(button('Edit')).toBeDefined();
  expect(button('Manage Memory')).toBeDefined();
});

it.each(['Edit', 'Forget'])('opens %s with the current rule revision and never offers Delete', async action => {
  client.setQueryData(memoryQueryKeys.entry(RULE.id), { ...RULE, currentRevision: { id: 'old-revision' } });
  vi.mocked(fetchMemoryEntry).mockResolvedValue(RULE);
  await render(<AppliedRuleActions entryId={RULE.id} dialogId="dialog-1" navigate={navigate} />);

  expect(fetchMemoryEntry).not.toHaveBeenCalled();
  await click('Rule actions');
  expect(fetchMemoryEntry).toHaveBeenCalledExactlyOnceWith(RULE.id, expect.any(AbortSignal));
  expect(button('Delete')).toBeUndefined();
  await click(action);
  expect(container.querySelector('[role="dialog"]')?.textContent).toBe(`${action} current-rule-revision`);
});

it('opens the source from the current authorized rule, and honors read-only permissions', async () => {
  access.manage = false;
  vi.mocked(fetchMemoryEntry).mockResolvedValue(RULE);
  await render(<AppliedRuleActions entryId={RULE.id} dialogId="dialog-1" navigate={navigate} />);
  await click('Rule actions');

  expect(button('Edit')?.disabled).toBe(true);
  expect(button('Forget')?.disabled).toBe(true);
  await click('Open Original Chat');
  expect(openMingoDialog).toHaveBeenCalledWith('source-dialog', { navigate });
});

it('keeps only Manage Memory when the current rule is unavailable', async () => {
  client.setQueryData(memoryQueryKeys.entry(RULE.id), RULE);
  vi.mocked(fetchMemoryEntry).mockResolvedValue(null);
  vi.mocked(resolveManageMemoryHref).mockResolvedValue('/customers/a?tab=memory');
  await render(<AppliedRuleActions entryId={RULE.id} dialogId="dialog-1" navigate={navigate} />);
  await click('Rule actions');

  expect(button('Edit')).toBeUndefined();
  expect(button('Forget')).toBeUndefined();
  expect(button('Open Original Chat')).toBeUndefined();
  await click('Manage Memory');
  expect(resolveManageMemoryHref).toHaveBeenCalledWith('dialog-1');
  expect(navigate).toHaveBeenCalledWith('/customers/a?tab=memory');
});

it('leaves a session note out and restores it using the updated server context', async () => {
  vi.mocked(fetchChatMemoryContext).mockResolvedValue(CONTEXT);
  vi.mocked(setChatSessionNoteExcluded)
    .mockResolvedValueOnce({ ...CONTEXT, version: 2, excludedSessionNoteIds: [NOTE.id] })
    .mockResolvedValueOnce({ ...CONTEXT, version: 3 });
  await render(<AppliedSessionNoteActions dialogId="dialog-1" entryId={NOTE.id} />);

  await click('Leave out of this chat');
  expect(setChatSessionNoteExcluded).toHaveBeenLastCalledWith({
    dialogId: 'dialog-1',
    entryId: NOTE.id,
    excluded: true,
  });
  expect(button('Keep')).toBeDefined();
  await click('Use in this chat');
  expect(setChatSessionNoteExcluded).toHaveBeenLastCalledWith({
    dialogId: 'dialog-1',
    entryId: NOTE.id,
    excluded: false,
  });
  expect(button('Leave out of this chat')).toBeDefined();
  await click('Keep');
  expect(container.querySelector('[role="dialog"]')?.textContent).toBe('Keep current-note-revision');
});

it('does not offer actions if the note is absent from the current authorized session', async () => {
  vi.mocked(fetchChatMemoryContext).mockResolvedValue({ ...CONTEXT, sessionEntries: [] });
  await render(<AppliedSessionNoteActions dialogId="dialog-1" entryId={NOTE.id} />);
  expect(button('Keep')).toBeUndefined();
  expect(button('Leave out of this chat')).toBeUndefined();
});

it('matches a Relay note against raw session exclusions and sends the raw ID when restoring it', async () => {
  const encoded = toGlobalId('MingoMemoryEntry', NOTE.id);
  vi.mocked(fetchChatMemoryContext).mockResolvedValue({
    ...CONTEXT,
    excludedSessionNoteIds: [NOTE.id],
  });
  vi.mocked(setChatSessionNoteExcluded).mockResolvedValue({ ...CONTEXT, version: 2 });
  await render(<AppliedSessionNoteActions dialogId="dialog-1" entryId={encoded} />);

  await click('Use in this chat');
  expect(setChatSessionNoteExcluded).toHaveBeenCalledExactlyOnceWith({
    dialogId: 'dialog-1',
    entryId: NOTE.id,
    excluded: false,
  });
});

it('keeps the Keep dialog open when a background read of the chat context fails', async () => {
  vi.mocked(fetchChatMemoryContext).mockResolvedValueOnce(CONTEXT).mockRejectedValue(new Error('offline'));
  await render(<AppliedSessionNoteActions dialogId="dialog-1" entryId={NOTE.id} />);
  await click('Keep');
  await act(async () => client.refetchQueries());
  await settle();

  expect(fetchChatMemoryContext).toHaveBeenCalledTimes(2);
  expect(button('Leave out of this chat')).toBeUndefined();
  expect(container.querySelector('[role="dialog"]')?.textContent).toBe('Keep current-note-revision');
});
