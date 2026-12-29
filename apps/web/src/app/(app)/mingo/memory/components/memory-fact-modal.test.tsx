import { ok } from 'node:assert/strict';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished, vi } from 'vitest';
import { asInstant } from '@/lib/graphql-scalars';
import type { MemoryEntry } from '../api/memory-api';
import { MemoryWriteError } from '../api/memory-write-error';
import { MemoryFactModal } from './memory-fact-modal';

const { create, update } = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn() }));

vi.mock('../hooks/use-memory-mutations', () => ({
  useMemoryMutations: () => ({ create: { mutate: create }, update: { mutate: update }, promote: {} }),
}));
vi.mock('./memory-history', () => ({ MemoryHistory: () => null }));
vi.mock('@/app/(app)/monitoring/profiles/use-profile-customers', () => ({
  useProfileCustomers: () => ({ options: [] }),
}));
vi.mock('@/app/(app)/tickets/hooks/use-ticket-options', () => ({
  useOrganizationOptions: () => ({
    options: [{ value: 'org-2', label: 'Second customer' }],
    isLoading: false,
  }),
}));

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= NoopResizeObserver;
// jsdom has no scrolling: record the refusal's scroll into view instead.
const scrollIntoView = vi.fn();
Element.prototype.scrollIntoView = scrollIntoView;

it('closes the customer dropdown after adding a customer and submits both customer IDs', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(
        <MemoryFactModal
          mode="add"
          isOpen
          defaultOrganization={{ id: 'org-1', name: 'First customer' }}
          onClose={() => {}}
        />,
      );
    });

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    ok(dialog);
    const customerInput = dialog.querySelector<HTMLInputElement>('input[placeholder="Add More..."]');
    ok(customerInput);
    act(() => customerInput.focus());
    const option = document.querySelector<HTMLElement>('[role="option"]');
    ok(option);
    expect(option.textContent).toBe('Second customer');
    act(() => option.click());
    expect(document.querySelector('[role="listbox"]')).toBeNull();

    const rule = dialog.querySelector<HTMLTextAreaElement>('textarea');
    ok(rule);
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    act(() => {
      setValue?.call(rule, 'Patch on Sundays.');
      rule.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => dialog.querySelector<HTMLButtonElement>('button[type="submit"]')?.click());
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({ scope: { kind: 'CUSTOMER', organizationIds: ['org-1', 'org-2'] } }),
      }),
      expect.anything(),
    );
  } finally {
    act(() => root.unmount());
    container.remove();
    create.mockClear();
  }
});

it('sends a Rule over 2,000 characters for server budget validation', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<MemoryFactModal mode="add" isOpen onClose={() => {}} />));
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const textarea = dialog?.querySelector<HTMLTextAreaElement>('textarea');
    ok(textarea);
    const text = 'Patch on Sundays. '.repeat(130).trim();
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    act(() => {
      setValue?.call(textarea, text);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => dialog?.querySelector<HTMLButtonElement>('button[type="submit"]')?.click());

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.objectContaining({ text }) }),
      expect.anything(),
    );
  } finally {
    act(() => root.unmount());
    container.remove();
    create.mockClear();
  }
});

function typeInto(textarea: HTMLTextAreaElement, text: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  act(() => {
    setValue?.call(textarea, text);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function openAddRule() {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(<MemoryFactModal mode="add" isOpen onClose={() => {}} />));
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
  const textarea = dialog?.querySelector<HTMLTextAreaElement>('textarea');
  ok(dialog && textarea);
  const save = () => act(async () => dialog.querySelector<HTMLButtonElement>('button[type="submit"]')?.click());
  const cleanup = () => {
    act(() => root.unmount());
    container.remove();
    create.mockReset();
    update.mockReset();
  };
  return { dialog, textarea, save, cleanup };
}

it('keeps a refused save in the dialog, beside the action, until the text changes', async () => {
  const { dialog, textarea, save, cleanup } = await openAddRule();
  try {
    create.mockImplementation((_input, { onError }) =>
      onError(new MemoryWriteError('This rule is too long, shorten it.', 'MEMORY_INVALID_INPUT')),
    );
    typeInto(textarea, 'Patch on Sundays.');
    await save();
    expect(dialog.querySelector('[role="alert"]')?.textContent).toBe('This rule is too long, shorten it.');
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });

    typeInto(textarea, 'Patch on Sundays only.');
    expect(dialog.querySelector('[role="alert"]')).toBeNull();
  } finally {
    cleanup();
  }
});

it('marks the text field when the server names it', async () => {
  const { dialog, textarea, save, cleanup } = await openAddRule();
  try {
    create.mockImplementation((_input, { onError }) =>
      onError(new MemoryWriteError('Memory text is too long.', 'MEMORY_INVALID_INPUT', ['text'])),
    );
    typeInto(textarea, 'Patch on Sundays.');
    await save();
    expect(dialog.textContent).toContain('Memory text is too long.');
    expect(dialog.querySelector('[role="alert"]')).toBeNull();
  } finally {
    cleanup();
  }
});

it('says nothing in the dialog for a conflict: the toast and the refreshed list handle it', async () => {
  const { dialog, textarea, save, cleanup } = await openAddRule();
  try {
    create.mockImplementation((_input, { onError }) =>
      onError(new MemoryWriteError('Changed meanwhile.', 'MEMORY_REVISION_CONFLICT')),
    );
    typeInto(textarea, 'Patch on Sundays.');
    await save();
    expect(dialog.textContent).not.toContain('Changed meanwhile.');
  } finally {
    cleanup();
  }
});

it('sends a Note edit over 2,000 characters: the server decides the length', async () => {
  const entry = {
    id: 'entry-1',
    kind: 'NOTE',
    text: 'Printer on the 3rd floor.',
    scope: { kind: 'PERSONAL', organizations: [] },
    targets: [],
    allowedActions: ['EDIT'],
  } as unknown as MemoryEntry;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<MemoryFactModal mode="edit" entry={entry} isOpen onClose={() => {}} />));
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const textarea = dialog?.querySelector<HTMLTextAreaElement>('textarea');
    ok(dialog && textarea);
    const text = 'Printer note. '.repeat(170).trim();
    typeInto(textarea, text);
    await act(async () => dialog.querySelector<HTMLButtonElement>('button[type="submit"]')?.click());
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.objectContaining({ text }) }),
      expect.anything(),
    );
  } finally {
    act(() => root.unmount());
    container.remove();
    update.mockReset();
  }
});

it.each([
  ['RULE', 'NOTE', 'Mingo stops applying this as a rule'],
  ['NOTE', 'RULE', 'Mingo follows this rule'],
] as const)('converts %s to %s from Edit Fact with the same entry and scope', async (kind, nextKind, hint) => {
  const entry = {
    id: 'entry-1',
    kind,
    text: 'Northwind printers use VLAN 71.',
    scope: { kind: 'CUSTOMER', organizations: [{ id: 'org-1', name: 'Northwind' }] },
    targets: [],
    allowedActions: ['EDIT', 'PROMOTE'],
  } as unknown as MemoryEntry;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  onTestFinished(() => {
    act(() => root.unmount());
    container.remove();
    update.mockReset();
  });
  await act(async () => root.render(<MemoryFactModal mode="edit" entry={entry} isOpen onClose={() => {}} />));
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
  const option = dialog?.querySelector<HTMLButtonElement>(`#memory-fact-kind-${nextKind}`);
  ok(dialog && option);
  act(() => option.click());
  expect(dialog.textContent).toContain(hint);

  await act(async () => dialog.querySelector<HTMLButtonElement>('button[type="submit"]')?.click());
  expect(update).toHaveBeenCalledWith(
    {
      entry,
      kind: nextKind,
      content: { text: entry.text, targets: [], scope: { kind: 'CUSTOMER', organizationIds: ['org-1'] } },
    },
    expect.anything(),
  );
});

it('keeps an edited session rule in the same chat and offers no scope selector', async () => {
  const now = asInstant('2026-12-01T10:00:00Z');
  const entry: MemoryEntry = {
    id: 'entry-1',
    currentRevision: { id: 'revision-1' },
    kind: 'RULE',
    status: 'ACTIVE',
    text: 'Reset the test machine on Thursday.',
    scope: { kind: 'SESSION', organizations: [] },
    targets: [],
    author: { kind: 'TECHNICIAN', user: null },
    source: null,
    candidate: null,
    tokenEstimate: 5,
    createdAt: now,
    updatedAt: now,
    expiresAt: null,
    lastRecalledAt: null,
    allowedActions: ['EDIT', 'FORGET'],
  };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  onTestFinished(() => {
    act(() => root.unmount());
    container.remove();
    update.mockReset();
  });

  await act(async () =>
    root.render(<MemoryFactModal mode="edit" entry={entry} dialogId="dialog-1" isOpen onClose={() => {}} />),
  );
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
  const textarea = dialog?.querySelector<HTMLTextAreaElement>('textarea');
  ok(dialog && textarea);
  expect(dialog.textContent).toContain('This chat only');
  expect(dialog.querySelector('[role="radiogroup"]')).toBeNull();
  const text = 'Reset the test machine on Friday.';
  typeInto(textarea, text);
  await act(async () => dialog.querySelector<HTMLButtonElement>('button[type="submit"]')?.click());
  expect(update).toHaveBeenCalledWith(
    { entry, content: { text, targets: [], scope: { kind: 'SESSION', organizationIds: [] } } },
    expect.anything(),
  );
});

it('clears a refused save when the kind changes', async () => {
  const entry = {
    id: 'entry-1',
    kind: 'RULE',
    text: 'Patch on Sundays.',
    scope: { kind: 'PERSONAL', organizations: [] },
    targets: [],
    allowedActions: ['EDIT'],
  } as unknown as MemoryEntry;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  onTestFinished(() => {
    act(() => root.unmount());
    container.remove();
    update.mockReset();
  });
  update.mockImplementation((_input, { onError }) =>
    onError(new MemoryWriteError('Over the rule budget.', 'MEMORY_INVALID_INPUT')),
  );
  await act(async () => root.render(<MemoryFactModal mode="edit" entry={entry} isOpen onClose={() => {}} />));
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
  const note = dialog?.querySelector<HTMLButtonElement>('#memory-fact-kind-NOTE');
  ok(dialog && note);
  await act(async () => dialog.querySelector<HTMLButtonElement>('button[type="submit"]')?.click());
  expect(dialog.querySelector('[role="alert"]')?.textContent).toBe('Over the rule budget.');
  act(() => note.click());
  expect(dialog.querySelector('[role="alert"]')).toBeNull();
});
