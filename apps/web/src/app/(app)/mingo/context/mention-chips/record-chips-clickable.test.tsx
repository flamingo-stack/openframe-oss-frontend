/**
 * Every record Mingo names is a link, every time it names it. One answer names the record in each place markdown can
 * hold it, through the lib's real message and this app's real chips, while the name's lookup answers, finds nothing
 * and fails. `PAGE` is typed by the record kinds, so a new kind does not compile until it says where it opens.
 */
import {
  OPENFRAME_CHAT_RECORD_TYPE,
  OPENFRAME_RECORD_KINDS,
  OPENFRAME_RECORD_TYPE,
  type OpenFrameRecordKind,
  recordHref,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { ChatMessageEnhanced } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { type ChatRuntime, ChatRuntimeContext } from '@flamingo-stack/openframe-frontend-core/contexts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MEMORY_RULE_RECORD_TYPE } from '../../memory/chat/memory-record-type';
import { MDM_PROFILE_RECORD_TYPE } from '../context-types';
import { renderMingoRecordChip } from './render-mention';

const { ID, NAME } = vi.hoisted(() => ({ ID: '42', NAME: 'Acme North' }));

type Lookup = 'answers' | 'finds nothing' | 'fails';
const backend = vi.hoisted(() => ({ lookup: 'answers' as Lookup }));

/** What a lookup resolves to: the record, nothing, or an error. */
function look<T>(found: T, missing: T): T {
  if (backend.lookup === 'fails') throw new Error('The backend did not answer');
  return backend.lookup === 'answers' ? found : missing;
}

vi.mock('react-relay', () => ({
  graphql: (source: TemplateStringsArray) => source.join(''),
  readInlineData: () => null,
  useLazyLoadQuery: (query: string) => {
    if (query.includes('InsightGroupFindingsQuery')) return { insights: { edges: [] } };
    if (query.includes('InsightQuery')) return look({ insight: { title: NAME } }, { insight: { title: '' } });
    if (query.includes('KbQuery'))
      return look<{ knowledgeBaseItem: { name: string } | null }>(
        { knowledgeBaseItem: { name: NAME } },
        { knowledgeBaseItem: null },
      );
    if (query.includes('SoftwareQuery'))
      return look<{ software: { name: string } | null }>({ software: { name: NAME } }, { software: null });
    return look<{ node: object | null }>({ node: { __typename: 'Organization', name: NAME } }, { node: null });
  },
}));
const found = async <T,>(ok: T, missing: T) => look(ok, missing);
vi.mock('@/lib/fleet-api-client', () => ({
  fleetApiClient: {
    getPolicy: () =>
      found({ ok: true, data: { policy: { name: NAME } } }, { ok: false, data: { policy: { name: '' } } }),
    getQuery: () => found({ ok: true, data: { query: { name: NAME } } }, { ok: false, data: { query: { name: '' } } }),
  },
}));
vi.mock('@/lib/api-client', () => ({
  apiClient: {
    post: () =>
      found(
        {
          ok: true,
          data: { data: { ticket: { title: NAME }, conversationMemoryChatReference: { id: ID, title: NAME } } },
        },
        { ok: true, data: { data: { ticket: { title: '' }, conversationMemoryChatReference: { id: ID, title: '' } } } },
      ),
  },
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({ useAdminRoleGate: () => 'allowed' }));
vi.mock('@/app/(app)/monitoring/profiles/use-windows-mdm-profiles-gate', () => ({
  useWindowsMdmProfilesGate: () => 'on',
}));
vi.mock('../context-sources', () => ({ MINGO_CONTEXT_ENTITY_TYPES: [] }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/dashboard' }));

class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;
window.matchMedia ??= ((query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

/** The page each kind opens. A script or schedule that is gone opens its list. */
const PAGE: Record<OpenFrameRecordKind, RegExp> = {
  DEVICE: /^\/devices\/details/,
  SCRIPT: /^\/scripts/,
  TICKET: /^\/tickets\/dialog/,
  ORGANIZATION: /^\/customers\/details/,
  USER: /^\/settings\/employees\/details/,
  KB_ARTICLE: /^\/knowledge-base\/details/,
  KB_FOLDER: /^\/knowledge-base\/folders/,
  POLICY: /^\/monitoring\/policy/,
  QUERY: /^\/monitoring\/query/,
  SCHEDULED_SCRIPT: /^\/scripts\/schedules/,
  INSIGHT: /^\/incidents/,
  SOFTWARE: /^\/software/,
  VULNERABILITY: /^\/software\/vulnerabilit/,
};

const RECORDS: [string, RegExp][] = [
  ...OPENFRAME_RECORD_KINDS.map((kind): [string, RegExp] => [OPENFRAME_RECORD_TYPE[kind], PAGE[kind]]),
  [MDM_PROFILE_RECORD_TYPE, /^\/monitoring\/profile/],
  [OPENFRAME_CHAT_RECORD_TYPE, /^\/mingo\/chat/],
  [MEMORY_RULE_RECORD_TYPE, /^\/mingo\/memory/],
];

/** One answer that names the record in every place an answer can. */
const answerNaming = (link: string) =>
  [
    `## Handover for ${link}`,
    `${link} needs attention, and **${link}** needs it first.`,
    `| Record | Note |\n| --- | --- |\n| ${link} | see ${link} |`,
    `- [ ] Check ${link}\n- Tell ${link}`,
    `1. Open ${link}`,
    `> ${link}, again.`,
  ].join('\n\n');
const MENTIONS = 9;

const runtime = {
  endpoints: {},
  navigation: { mode: 'host', navigate: () => true, openExternal: () => {}, opensTabs: false },
  source: 'openframe',
} as unknown as ChatRuntime;

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
  vi.restoreAllMocks();
});

async function show(text: string) {
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <ChatRuntimeContext.Provider value={runtime}>
          <ChatMessageEnhanced
            role="assistant"
            parts={[{ type: 'text', text }]}
            renderRecordChip={renderMingoRecordChip}
          />
        </ChatRuntimeContext.Provider>
      </QueryClientProvider>,
    );
  });
}

const chips = () => [...container.querySelectorAll<HTMLElement>('[data-testid="inline-chip"]')];
const pageOf = (chip: HTMLElement) => (chip.closest('a') ?? chip.querySelector('a'))?.getAttribute('href') ?? 'no link';

describe('every record an answer names is a link, every time', () => {
  describe.each<Lookup>(['answers', 'finds nothing', 'fails'])('when the lookup %s', lookup => {
    it.each(RECORDS)('%s', async (type, page) => {
      backend.lookup = lookup;

      await show(answerNaming(`[${NAME}](${recordHref(type, ID)})`));

      await vi.waitFor(() => expect(chips()).toHaveLength(MENTIONS));
      await vi.waitFor(
        () =>
          expect(
            chips()
              .map(pageOf)
              .filter(href => !page.test(href)),
          ).toEqual([]),
        { timeout: 4000 },
      );
      expect(container.textContent).not.toContain('record://');
    });
  });

  it('a page of the app is a link each time too', async () => {
    await show(answerNaming('[Add Device](/devices/new)'));
    const links = [...container.querySelectorAll('a')].map(link => link.getAttribute('href'));
    expect(links).toEqual(Array(MENTIONS).fill('/devices/new'));
  });
});
