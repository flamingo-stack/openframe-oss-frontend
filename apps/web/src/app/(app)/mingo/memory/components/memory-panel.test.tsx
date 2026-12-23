import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { MemoryPanel } from './memory-panel';

const list = vi.hoisted(() => ({
  useEntries: vi.fn(),
  refetch: vi.fn(),
  params: { search: '', tab: 'rules' },
  setParams: vi.fn(),
  gate: 'disabled',
  clicked: 'rules',
}));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<object>()),
  useApiParams: () => ({
    params: { ...list.params },
    pendingParams: { tab: list.clicked },
    setParam: vi.fn(),
    setParams: list.setParams,
  }),
  useCursorPager: () => ({}),
}));
vi.mock('@/app/(app)/tickets/hooks/use-ticket-options', () => ({
  useOrganizationOptions: () => ({ options: [] }),
}));
vi.mock('@/app/hooks/use-table-layout', async importOriginal => ({
  ...(await importOriginal<object>()),
  useTableGridGate: () => list.gate,
}));
vi.mock('../hooks/use-memory-entries', () => ({ MEMORY_PAGE_SIZE: 20, useMemoryEntries: list.useEntries }));
vi.mock('./loaded-rules-banner', () => ({ LoadedRulesBanner: () => null }));
vi.mock('./memory-fact-modal', () => ({ MemoryFactModal: () => null }));
vi.mock('./memory-history-dialog', () => ({ MemoryHistoryDialog: () => null }));
vi.mock('./memory-table', () => ({
  MemoryTable: () => {
    const { layout, maxHeight } = useTableGrid('memory-panel-test');
    return <output data-testid="table">{`${layout} ${maxHeight ?? 'page scroll'}`}</output>;
  },
}));

let container: HTMLDivElement;
let root: Root;

function renderPanel() {
  act(() => {
    root.render(
      <MemoryPanel
        organization={{ id: 'test-customer', name: 'Test Customer' }}
        storageKey="memory-panel-test"
        frame={({ content }) => content}
      />,
    );
  });
}

describe('MemoryPanel search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    list.params.search = '';
    list.params.tab = 'rules';
    list.gate = 'disabled';
    list.clicked = 'rules';
    list.useEntries.mockReturnValue({ refetch: list.refetch });
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it('limits input and the first search read when the URL contains 205 characters', () => {
    list.params.search = 'q'.repeat(205);
    renderPanel();

    const input = container.querySelector<HTMLInputElement>('input[placeholder="Search rules"]');
    expect(input?.maxLength).toBe(200);
    expect(input?.value).toBe('q'.repeat(200));
    expect(list.useEntries).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'q'.repeat(200) }));
  });

  it('drops an emoji that the 200-character limit falls inside, instead of sending half of it', () => {
    list.params.search = `${'a'.repeat(199)}😀`;
    renderPanel();

    const input = container.querySelector<HTMLInputElement>('input[placeholder="Search rules"]');
    expect(input?.value).toBe('a'.repeat(199));
    expect(list.useEntries).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'a'.repeat(199) }));
  });

  it.each([
    {
      error: Object.assign(new Error('Search text must be 200 characters or fewer.'), {
        code: 'MEMORY_INVALID_INPUT',
        field: 'search',
      }),
      message: 'Search must be 200 characters or fewer.',
    },
    {
      error: Object.assign(new Error('The memory page size must be between 1 and 100.'), {
        code: 'MEMORY_INVALID_INPUT',
        field: 'first',
      }),
      message: 'Check your search and filters, then try again.',
    },
    {
      error: new Error(
        'com.openframe.data.repository.chat.memory.ConversationMemoryManagementException: Memory filter text is too long.',
      ),
      message: "Couldn't load Memory.",
    },
    { error: new Error('java.lang.RuntimeException: internal query failed'), message: "Couldn't load Memory." },
  ])('shows a plain-language error and lets the reader retry', ({ error, message }) => {
    list.useEntries.mockReturnValue({ error, refetch: list.refetch });
    renderPanel();

    expect(container.textContent).toContain(message);
    expect(container.textContent).not.toContain('Exception');
    const retry = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Try Again');
    expect(retry).toBeDefined();
    act(() => retry?.click());
    expect(list.refetch).toHaveBeenCalledOnce();
  });

  it('scrolls with the page on Mingo › Memory too, instead of keeping the rows in what the page leaves', () => {
    list.gate = 'on';
    act(() => root.render(<MemoryPanel storageKey="memory-panel-test" frame={({ content }) => content} />));

    expect(container.querySelector('[data-testid="table"]')?.textContent).toBe('grid page scroll');
  });

  it('switches the list from the search row, with no tab bar', () => {
    renderPanel();

    expect(container.querySelector('[role="tab"]')).toBeNull();
    const pressed = Array.from(container.querySelectorAll('button[aria-pressed="true"]'), button => button.textContent);
    expect(new Set(pressed)).toEqual(new Set(['Rules']));
    const notes = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Notes');
    act(() => notes?.click());
    expect(list.setParams).toHaveBeenCalledWith({ tab: 'notes' });
  });

  it.each(['rules', 'notes', 'forgotten'])('offers Add Rule on %s, so the header keeps its height', tab => {
    list.params.tab = tab;
    const frame = vi.fn(({ content }: { content: ReactNode }) => content);
    act(() => root.render(<MemoryPanel storageKey="memory-panel-test" frame={frame} />));
    expect(frame).toHaveBeenLastCalledWith(expect.objectContaining({ addRule: expect.any(Function) as unknown }));

    act(() => root.render(<MemoryPanel storageKey="memory-panel-test" loading frame={frame} />));
    expect(frame).toHaveBeenLastCalledWith(expect.objectContaining({ addRule: null }));
  });

  it('opens the other list at its first row, wherever the page was scrolled', () => {
    const page = document.createElement('main');
    const scrollTo = vi.fn();
    page.scrollTo = scrollTo;
    document.body.appendChild(page);
    renderPanel();
    expect(scrollTo).not.toHaveBeenCalled();

    const notes = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Notes');
    act(() => notes?.click());
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: 'instant' });
    page.remove();
  });

  it('lights the clicked list at once, before the URL and the table follow', () => {
    list.clicked = 'notes';
    renderPanel();

    const pressed = Array.from(container.querySelectorAll('button[aria-pressed="true"]'), button => button.textContent);
    expect(new Set(pressed)).toEqual(new Set(['Notes']));
    expect(list.useEntries).toHaveBeenLastCalledWith(expect.objectContaining({ tab: 'rules' }));
  });
});
