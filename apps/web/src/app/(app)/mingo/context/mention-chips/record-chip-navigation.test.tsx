/**
 * A host chip (the lib's `RecordChip` with this app's own route) opens the record the way every chat link does: a plain
 * click through the chat runtime's navigation, a modifier click left to the browser, and a new-tab link to the page
 * alone where this window opens tabs (`navigation.opensTabs`). The vulnerability chip is the one with no fetch.
 * An incident chip resolves its finding or group without throwing, also when the incident is gone.
 */

import { type ChatRuntime, ChatRuntimeContext } from '@flamingo-stack/openframe-frontend-core/contexts';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toGlobalId } from '@/lib/relay-id';
import { routes } from '@/lib/routes';
import { renderMingoRecordChip } from './render-mention';

/** The Relay environment the chips see (a fresh one per test, so no lookup carries over) and the queries sent. */
const relay = vi.hoisted(() => ({ environment: {}, sent: [] as string[] }));

/** The backend: a known finding or group answers, anything else errors as `insight(id:)` / `insightGroup(id:)` do. */
function answer(query: string, { id, groupId }: { id: string; groupId?: string }) {
  if (query.includes('query relayMentionChipsInsightQuery') && id === toGlobalId('Insight', 'finding-1')) {
    return { insight: { title: 'Disk space low' } };
  }
  if (query.includes('query relayMentionChipsInsightGroupQuery')) {
    if (id === toGlobalId('InsightGroup', 'group-1')) {
      const edges = groupId === 'group-1' ? [{ node: { id: toGlobalId('Insight', 'finding-2') } }] : [];
      return {
        insightGroup: { title: 'Disk space low on three devices' },
        insights: { edges },
      };
    }
    if (id === toGlobalId('InsightGroup', 'empty-group')) {
      return { insightGroup: { title: 'Disk space low' }, insights: { edges: [] } };
    }
  }
  throw new Error('Record unavailable');
}

vi.mock('react-relay', () => ({
  graphql: (source: TemplateStringsArray) => source.join(''),
  useLazyLoadQuery: (query: string, variables: { id: string; groupId?: string }) => answer(query, variables),
  useRelayEnvironment: () => relay.environment,
  fetchQuery: (_environment: unknown, query: string, variables: { id: string; groupId?: string }) => ({
    toPromise: () => {
      relay.sent.push(`${query.match(/query (\w+)/)?.[1]} ${variables.id}`);
      try {
        return Promise.resolve(answer(query, variables));
      } catch (error) {
        return Promise.reject(error);
      }
    },
  }),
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
  relay.environment = {};
  relay.sent.length = 0;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

/** Draws the chip and lets its lookup settle (an incident chip suspends on it). */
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

/** What a streaming answer does to its chips: the message is drawn again from scratch. */
async function remount(record: Parameters<typeof renderMingoRecordChip>[0]) {
  act(() => root.unmount());
  root = createRoot(container);
  await renderChip(true, record);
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
  beforeEach(() => {
    vi.spyOn(console, 'error');
  });

  /** An incident lookup that misses is an answer, not a failure: nothing reaches an error boundary or the console. */
  function expectNothingLogged() {
    expect(console.error).not.toHaveBeenCalled();
  }

  it('opens the detail for a standalone finding', async () => {
    await renderChip(true, { type: 'insight', id: 'finding-1' });
    expect(nameLink()?.getAttribute('aria-label')).toBe('Disk space low');
    expect(nameLink()?.getAttribute('href')).toBe(routes.incidents.details(toGlobalId('Insight', 'finding-1')));
    expectNothingLogged();
  });

  it.each(['group-1', toGlobalId('InsightGroup', 'group-1')])('opens the latest finding for group %s', async id => {
    await renderChip(true, { type: 'insight', id });
    expect(nameLink()?.getAttribute('aria-label')).toBe('Disk space low on three devices');
    expect(nameLink()?.getAttribute('href')).toBe(routes.incidents.details(toGlobalId('Insight', 'finding-2')));
    expectNothingLogged();
  });

  it('keeps the incidents list available for a group without findings', async () => {
    await renderChip(true, { type: 'insight', id: 'empty-group' });
    expect(nameLink()?.getAttribute('aria-label')).toBe('Disk space low');
    expect(nameLink()?.getAttribute('href')).toBe(routes.incidents.list);
    expectNothingLogged();
  });

  it('draws an incident that is gone as its mention, leading to the incidents list', async () => {
    await renderChip(true, { type: 'insight', id: 'gone-1', label: 'Disk space low on MacBook' });
    expect(nameLink()?.getAttribute('aria-label')).toBe('Disk space low on MacBook');
    expect(nameLink()?.getAttribute('href')).toBe(routes.incidents.list);
    expectNothingLogged();
  });

  it('names an incident that is gone by its id when the mention carries no label', async () => {
    await renderChip(true, { type: 'insight', id: 'gone-1' });
    expect(nameLink()?.getAttribute('aria-label')).toBe('gone-1');
    expectNothingLogged();
  });

  it('asks once for an incident that is gone, however often a streaming answer draws it again', async () => {
    const gone = { type: 'insight', id: 'gone-1', label: 'Disk space low on MacBook' };
    await renderChip(true, gone);
    await remount(gone);
    await remount(gone);
    expect(relay.sent).toEqual([
      `relayMentionChipsInsightQuery ${toGlobalId('Insight', 'gone-1')}`,
      `relayMentionChipsInsightGroupQuery ${toGlobalId('InsightGroup', 'gone-1')}`,
    ]);
    expect(nameLink()?.getAttribute('aria-label')).toBe('Disk space low on MacBook');
    expectNothingLogged();
  });
});
