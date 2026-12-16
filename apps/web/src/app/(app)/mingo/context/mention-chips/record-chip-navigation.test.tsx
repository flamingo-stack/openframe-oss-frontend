/**
 * A host chip (the lib's `RecordChip` with this app's own route) opens the record the way every chat link does: a plain
 * click through the chat runtime's navigation, a modifier click left to the browser, and a new-tab link to the page
 * alone where this window opens tabs (`navigation.opensTabs`). The vulnerability chip is the one with no fetch.
 * An incident chip asks for a group mention (Fix with Mingo's) through the group's findings, never as a finding: that
 * query errors on any id that is not a finding's. A script or schedule chip reads through `node(id:)`, which answers null
 * for one that is gone: the chip then leads to its list, with no error.
 */

import { type ChatRuntime, ChatRuntimeContext } from '@flamingo-stack/openframe-frontend-core/contexts';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toGlobalId } from '@/lib/relay-id';
import { routes } from '@/lib/routes';
import { renderMingoRecordChip } from './render-mention';

interface Variables {
  id?: string;
  groupId?: string;
}

/** Every query a chip read, in order: its operation, variables and fetch policy. */
const relay = vi.hoisted(() => ({
  reads: [] as { operation: string | undefined; variables: Variables; fetchPolicy: string | undefined }[],
}));

/** `node(id:)`: a script or schedule that exists, null for any other (deleted, or never this tenant's). */
const LIVE_NODES: Record<string, { __typename: string; name: string }> = {
  [toGlobalId('Script', 'script-1')]: { __typename: 'Script', name: 'Clear temp files' },
  [toGlobalId('ScriptSchedule', 'schedule-1')]: { __typename: 'ScriptSchedule', name: 'Nightly cleanup' },
};

/** The backend: the findings list answers any group id (empty when it is none), `insight(id:)` and `insightGroup(id:)`
 *  error on an id that is not theirs. */
function answer(query: string, { id, groupId }: Variables) {
  if (query.includes('query relayMentionChipsNodeQuery')) return { node: (id && LIVE_NODES[id]) || null };
  if (query.includes('query relayMentionChipsInsightGroupFindingsQuery')) {
    return { insights: { edges: groupId === 'group-1' ? [{ node: { id: toGlobalId('Insight', 'finding-2') } }] : [] } };
  }
  if (query.includes('query relayMentionChipsInsightGroupQuery') && id === toGlobalId('InsightGroup', 'group-1')) {
    return { insightGroup: { title: 'Disk space low on three devices' } };
  }
  if (query.includes('query relayMentionChipsInsightQuery') && id === toGlobalId('Insight', 'finding-1')) {
    return { insight: { title: 'Disk space low' } };
  }
  throw new Error('Record unavailable');
}

vi.mock('react-relay', () => ({
  graphql: (source: TemplateStringsArray) => source.join(''),
  useLazyLoadQuery: (query: string, variables: Variables, options?: { fetchPolicy?: string }) => {
    relay.reads.push({ operation: query.match(/query (\w+)/)?.[1], variables, fetchPolicy: options?.fetchPolicy });
    return answer(query, variables);
  },
}));
vi.mock('./rest-mention-chips', () => ({ RestMentionChip: vi.fn() }));
vi.mock('../context-sources', () => ({ MINGO_CONTEXT_ENTITY_TYPES: [] }));

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/dashboard' }));

// The lib `Tag` measures its label for the truncation tooltip; jsdom has no `ResizeObserver`.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

const CVE = 'CVE-2024-1234';
const HREF = routes.software.vulnerability(CVE);
const navigate = vi.fn(() => true);
const openExternal = vi.fn();

function runtimeFor(opensTabs: boolean): ChatRuntime {
  return {
    endpoints: {},
    navigation: { mode: 'host', navigate, openExternal, decideNewTab: () => false, opensTabs },
    source: 'openframe',
  } as unknown as ChatRuntime;
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  navigate.mockClear();
  openExternal.mockClear();
  relay.reads.length = 0;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

async function renderChip(
  opensTabs: boolean,
  record: Parameters<typeof renderMingoRecordChip>[0] = { type: 'vulnerability', id: CVE },
) {
  await act(async () => {
    root.render(
      <ChatRuntimeContext.Provider value={runtimeFor(opensTabs)}>
        {renderMingoRecordChip(record)}
      </ChatRuntimeContext.Provider>,
    );
  });
}

const nameLink = () => container.querySelector<HTMLAnchorElement>('a:not([target="_blank"])');
const newTabLink = () => container.querySelector<HTMLAnchorElement>('a[target="_blank"]');

function click(anchor: HTMLAnchorElement, init: MouseEventInit = {}) {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });
  act(() => {
    anchor.dispatchEvent(event);
  });
  return event;
}

describe('a host record chip', () => {
  it('follows the chat runtime navigation, like every chat link', async () => {
    await renderChip(true);
    const anchor = nameLink();
    if (!anchor) throw new Error('chip rendered no link');
    // The chip's link names the whole record (its last word may sit in a second anchor, beside the action).
    expect(anchor.getAttribute('aria-label')).toBe(CVE);
    const event = click(anchor);
    expect(event.defaultPrevented).toBe(true);
    expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ href: HREF }));
  });

  it('lets a modifier click hand the href to the browser', async () => {
    await renderChip(true);
    const anchor = nameLink();
    if (!anchor) throw new Error('chip rendered no link');
    const event = click(anchor, { metaKey: true });
    expect(event.defaultPrevented).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('offers the page alone in a new tab where this window opens tabs, and nowhere else', async () => {
    await renderChip(true);
    expect(newTabLink()?.getAttribute('href')).toBe(HREF);
    act(() => root.unmount());
    root = createRoot(container);
    await renderChip(false);
    expect(newTabLink()).toBeNull();
  });
});

describe('an incident chip', () => {
  /** A read stored in Relay's store, so a chip a streaming answer draws again does not ask again. */
  const read = (operation: string, variables: Variables) => ({ operation, variables, fetchPolicy: 'store-or-network' });

  it('opens the detail for a standalone finding', async () => {
    const error = vi.spyOn(console, 'error');
    await renderChip(true, { type: 'insight', id: 'finding-1' });
    expect(nameLink()?.getAttribute('aria-label')).toBe('Disk space low');
    expect(nameLink()?.getAttribute('href')).toBe(routes.incidents.details(toGlobalId('Insight', 'finding-1')));
    expect(relay.reads).toEqual([
      read('relayMentionChipsInsightGroupFindingsQuery', { groupId: 'finding-1' }),
      read('relayMentionChipsInsightQuery', { id: toGlobalId('Insight', 'finding-1') }),
    ]);
    expect(error).not.toHaveBeenCalled();
  });

  it.each(['group-1', toGlobalId('InsightGroup', 'group-1')])(
    'opens the latest finding for group %s, never asking for it as a finding',
    async id => {
      const error = vi.spyOn(console, 'error');
      await renderChip(true, { type: 'insight', id });
      expect(nameLink()?.getAttribute('aria-label')).toBe('Disk space low on three devices');
      expect(nameLink()?.getAttribute('href')).toBe(routes.incidents.details(toGlobalId('Insight', 'finding-2')));
      expect(relay.reads).toEqual([
        read('relayMentionChipsInsightGroupFindingsQuery', { groupId: 'group-1' }),
        read('relayMentionChipsInsightGroupQuery', { id: toGlobalId('InsightGroup', 'group-1') }),
      ]);
      expect(error).not.toHaveBeenCalled();
    },
  );

  it('draws a finding that is gone as its mention, leading to the incidents list', async () => {
    // The finding's error reaches the chip's boundary, which logs it: out of scope until the backend answers null.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await renderChip(true, { type: 'insight', id: 'gone-1', label: 'Disk space low on MacBook' });
    expect(nameLink()?.getAttribute('aria-label')).toBe('Disk space low on MacBook');
    expect(nameLink()?.getAttribute('href')).toBe(routes.incidents.list);
  });

  it('names a finding that is gone by its id when the mention carries no label', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await renderChip(true, { type: 'insight', id: 'gone-1' });
    expect(nameLink()?.getAttribute('aria-label')).toBe('gone-1');
  });
});

describe('a script or schedule chip', () => {
  const nodeRead = (id: string) => ({
    operation: 'relayMentionChipsNodeQuery',
    variables: { id },
    fetchPolicy: 'store-or-network',
  });

  it.each([
    ['script', 'script-1', 'Script', 'Clear temp files', routes.scripts.details],
    ['scheduledScript', 'schedule-1', 'ScriptSchedule', 'Nightly cleanup', routes.scripts.schedules.details],
  ] as const)(
    'opens the details of a %s that exists, by its current name',
    async (type, id, typename, name, details) => {
      const error = vi.spyOn(console, 'error');
      await renderChip(true, { type, id, label: 'old name' });
      expect(nameLink()?.getAttribute('aria-label')).toBe(name);
      expect(nameLink()?.getAttribute('href')).toBe(details(toGlobalId(typename, id)));
      expect(relay.reads).toEqual([nodeRead(toGlobalId(typename, id))]);
      expect(error).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['script', 'Script', routes.scripts.list],
    ['scheduledScript', 'ScriptSchedule', routes.scripts.schedules.list],
  ] as const)(
    'draws a %s that is gone as its mention, leading to its list, with no error',
    async (type, typename, list) => {
      const error = vi.spyOn(console, 'error');
      await renderChip(true, { type, id: 'deleted-1', label: 'qa-script-s1' });
      expect(nameLink()?.getAttribute('aria-label')).toBe('qa-script-s1');
      expect(nameLink()?.getAttribute('href')).toBe(list);
      expect(relay.reads).toEqual([nodeRead(toGlobalId(typename, 'deleted-1'))]);
      expect(error).not.toHaveBeenCalled();
    },
  );

  it('names a script that is gone by its id when the mention carries no label', async () => {
    await renderChip(true, { type: 'script', id: 'deleted-2' });
    expect(nameLink()?.getAttribute('aria-label')).toBe('deleted-2');
    expect(nameLink()?.getAttribute('href')).toBe(routes.scripts.list);
  });
});
