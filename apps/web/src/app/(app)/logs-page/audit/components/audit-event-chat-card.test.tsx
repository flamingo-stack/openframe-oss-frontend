/**
 * An audit event in Mingo's answer, over the real Relay environment and a fake network: the event's row (action, the
 * warning triangle, when, who, outcome) linking to its page through the chat's navigation; the archive and not-found
 * words for an event it cannot show; a failed read still leading to the page; nothing while the audit log is off.
 */

import { type ChatRuntime, ChatRuntimeContext } from '@flamingo-stack/openframe-frontend-core/contexts';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { routes } from '@/lib/routes';
import {
  AUDIT_EVENT_ARCHIVED,
  AUDIT_EVENT_LOAD_ERROR,
  AUDIT_EVENT_NOT_FOUND,
  AUDIT_HAS_FAILURES_HINT,
} from '../lib/audit-event-fields';
import { AuditEventChatCard } from './audit-event-chat-card';

const gate = vi.hoisted(() => ({ value: 'on' as FeatureFlagGate }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/mingo',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/app/hooks/use-audit-log-gate', () => ({ useAuditLogGate: () => gate.value }));

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const names = ['auditEventChatCardQuery', 'auditChainFields_details'];
  const loaded = await Promise.all(names.map(name => import(`@/__generated__/${name}.graphql.ts`)));
  const artifacts = Object.fromEntries(names.map((name, index) => [name, loaded[index].default]));
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    // CommonJS: the provider is only on `default`.
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) => {
      const name = /(?:fragment|query|mutation)\s+(\w+)/.exec(strings.join(''))?.[1] ?? '';
      return artifacts[name] ?? {};
    },
  };
});

/** A script run Mingo started for Kai that failed on some of its devices. */
const EVENT = {
  id: 'audit-event-1',
  eventId: 'evt-1',
  occurredAt: '2026-12-01T09:30:00Z',
  action: 'script.run',
  actionLabel: 'Script run',
  outcome: 'SUCCESS',
  reason: null,
  actorType: 'MINGO',
  actorName: 'Mingo',
  actorEmail: null,
  onBehalfOfName: 'Kai Novak',
  deviceName: null,
  device: null,
  parentEventId: null,
  rootEventId: null,
  childCount: 3,
  targetType: 'SCRIPT',
  targetTypeLabel: 'Script',
  targetId: 'script-1',
  targetName: 'Clear temp files',
  hasFailures: true,
};

type Answer = { data: unknown; errors?: unknown[] } | Error | Promise<never>;

let answer: Answer;
let requests: { name: string; variables: Record<string, unknown> }[] = [];
let container: HTMLDivElement;
let root: Root;
const navigate = vi.fn(() => true);

const runtime = {
  endpoints: {},
  navigation: { mode: 'host', navigate, openExternal: vi.fn(), decideNewTab: () => false, opensTabs: false },
  source: 'openframe',
} as unknown as ChatRuntime;

/** `auditEvent` answered with an error on the field (its value null beside it), as a nullable field fails. */
const fieldError = (code: string): Answer => ({
  data: { auditEvent: null },
  errors: [{ message: `Audit event: ${code}`, path: ['auditEvent'], extensions: { code, httpStatus: 404 } }],
});

async function render(eventId = 'evt-1') {
  const environment = new Environment({
    network: Network.create(async (request, variables) => {
      requests.push({ name: request.name, variables });
      if (answer instanceof Error) throw answer;
      return (await answer) as never;
    }),
    store: new Store(new RecordSource()),
  });
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={environment}>
        <ChatRuntimeContext.Provider value={runtime}>
          <AuditEventChatCard eventId={eventId} />
        </ChatRuntimeContext.Provider>
      </RelayEnvironmentProvider>,
    ),
  );
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
}

const text = () => container.textContent ?? '';
const link = () => container.querySelector('a');

/** jsdom has no `ResizeObserver`; the lib `Tag` measures its label with one. */
class IdleResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => vi.stubGlobal('ResizeObserver', IdleResizeObserver));
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  gate.value = 'on';
  answer = { data: { auditEvent: EVENT } };
  requests = [];
  navigate.mockClear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('the audit event card in a Mingo answer', () => {
  it("draws the event's row and opens its page through the chat's navigation", async () => {
    await render();
    expect(requests).toEqual([{ name: 'auditEventChatCardQuery', variables: { id: 'evt-1' } }]);
    expect(text()).toContain('Script run');
    expect(text()).toContain('Kai Novak via Mingo');
    expect(text()).toContain('Success');
    // The triangle is for the eye; a screen reader hears the failures in the link's name, which is all it reads.
    expect(container.querySelector('svg.text-ods-warning')?.getAttribute('aria-hidden')).toBe('true');
    expect(link()?.getAttribute('href')).toBe(routes.logs.auditEvent('evt-1'));
    expect(link()?.getAttribute('aria-label')).toContain(
      `Script run, ${AUDIT_HAS_FAILURES_HINT}, Success, Kai Novak via Mingo`,
    );

    act(() => link()?.click());
    expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ href: routes.logs.auditEvent('evt-1') }));
  });

  it('draws no warning for an event whose work all went through', async () => {
    answer = { data: { auditEvent: { ...EVENT, hasFailures: false } } };
    await render();
    expect(text()).toContain('Script run');
    expect(container.querySelector('svg.text-ods-warning')).toBeNull();
    expect(link()?.getAttribute('aria-label')).toContain('Script run, Success, Kai Novak via Mingo');
    expect(link()?.getAttribute('aria-label')).not.toContain(AUDIT_HAS_FAILURES_HINT);
  });

  it('says an event is in the archive, or was not found, and still leads to its page', async () => {
    answer = fieldError('AUDIT_EVENT_ARCHIVED');
    await render();
    expect(text()).toBe(AUDIT_EVENT_ARCHIVED);
    expect(link()?.getAttribute('href')).toBe(routes.logs.auditEvent('evt-1'));

    act(() => root.unmount());
    root = createRoot(container);
    answer = fieldError('NOT_FOUND');
    await render();
    expect(text()).toBe(AUDIT_EVENT_NOT_FOUND);
  });

  it('says a failed read failed, with the page one click away', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answer = fieldError('INTERNAL_ERROR');
    await render();
    expect(text()).toBe(AUDIT_EVENT_LOAD_ERROR);
    expect(link()?.getAttribute('href')).toBe(routes.logs.auditEvent('evt-1'));

    act(() => root.unmount());
    root = createRoot(container);
    answer = new Error('Internal server error');
    await render();
    expect(text()).toBe(AUDIT_EVENT_LOAD_ERROR);
  });

  it('keeps the room of the outcome tag and the chevron while its event is read', async () => {
    /** The box's places in order: how many lines the text holds, the tag by its height, the chevron. */
    const places = (box: Element | null | undefined) => {
      const [lines, tag, chevron, ...rest] = Array.from(box?.children ?? []);
      return [lines?.children.length, tag?.classList.contains('h-[1.125rem]'), chevron?.matches('svg'), rest.length];
    };
    answer = new Promise<never>(() => {});
    await render();
    // The innermost: the boundary around the card is busy too.
    expect(places([...container.querySelectorAll('[aria-busy="true"]')].at(-1))).toEqual([2, true, true, 0]);

    act(() => root.unmount());
    root = createRoot(container);
    answer = { data: { auditEvent: EVENT } };
    await render();
    expect(places(link()?.firstElementChild)).toEqual([2, true, true, 0]);
    expect(container.querySelector('[aria-busy]')).toBeNull();
  });

  it('draws its loading form while the event or the gate is read, and nothing while the audit log is off', async () => {
    answer = new Promise<never>(() => {});
    await render();
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(link()).toBeNull();

    act(() => root.unmount());
    root = createRoot(container);
    gate.value = 'loading';
    requests = [];
    await render();
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    expect(requests).toEqual([]);

    act(() => root.unmount());
    root = createRoot(container);
    gate.value = 'off';
    await render();
    expect(container.innerHTML).toBe('');
    expect(requests).toEqual([]);
  });
});
