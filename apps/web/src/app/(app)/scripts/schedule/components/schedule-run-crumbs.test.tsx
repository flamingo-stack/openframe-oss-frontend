/**
 * A schedule run's header breadcrumbs (CU-17tkuw6e71m), over the real page, a real Relay store and a fake network:
 * "Scheduled Scripts / <schedule> / Script Schedule Execution Details", the schedule linking to its page.
 * - the schedule is read apart from the run, so the title never waits for it; a bar stands in while the run or the
 *   schedule is read
 * - a schedule that cannot be read (deleted: the field is non-null, so the read fails) leaves its level out, never the
 *   title; an id that is no run has no schedule to read
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, Observable, RecordSource, Store } from 'relay-runtime';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { routes } from '@/lib/routes';

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const names = ['scheduleRunDetailRelayQuery', 'scheduleRunCrumbsQuery'];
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
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/scripts/schedules/run',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));
// The run's executions are their own island, with nothing to say about the header.
vi.mock('../../shared/components/executions-table', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ExecutionsTabShell: () => null,
}));

import { ScheduleRunDetailsView } from './schedule-run-details-view';

const TITLE = 'Script Schedule Execution Details';

const RUN = {
  __typename: 'ScheduleRun',
  id: 'run-1',
  executionId: 'exec-1',
  scheduleId: 'schedule-1',
  status: 'SUCCESS',
  totalMachineCount: 2,
  respondedMachineCount: 2,
  dispatchedAt: '2026-12-01T09:30:00Z',
  finishedAt: '2026-12-01T09:31:00Z',
  initiator: null,
};

type Answer = { data: unknown; errors?: unknown[] } | Error | 'pending';

/** What the fake server answers, by operation. */
let answers: Record<string, Answer>;
let requests: string[];

function environment() {
  const network = Network.create(request =>
    Observable.create(sink => {
      requests.push(request.name);
      const answer = answers[request.name];
      if (!answer) {
        sink.error(new Error(`No answer for ${request.name}`));
        return;
      }
      if (answer === 'pending') return;
      if (answer instanceof Error) {
        sink.error(answer);
        return;
      }
      sink.next(answer as never);
      sink.complete();
    }),
  );
  return new Environment({ network, store: new Store(new RecordSource()) });
}

/** jsdom has no `ResizeObserver`; the title block measures its title with one: an observer that never fires. */
class IdleResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => vi.stubGlobal('ResizeObserver', IdleResizeObserver));
afterAll(() => vi.unstubAllGlobals());

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  answers = {
    scheduleRunDetailRelayQuery: { data: { node: RUN } },
    scheduleRunCrumbsQuery: { data: { scriptSchedule: { id: 'schedule-1', name: 'Nightly cleanup' } } },
  };
  requests = [];
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

async function open() {
  await act(async () => {
    root.render(
      <RelayEnvironmentProvider environment={environment()}>
        <InColumn>
          <ScheduleRunDetailsView runId="run-1" />
        </InColumn>
      </RelayEnvironmentProvider>,
    );
  });
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
}

const SCHEDULE = routes.scripts.schedules.details('schedule-1');

describe("a schedule run's header breadcrumbs (CU-17tkuw6e71m)", () => {
  it('puts the schedule between Scheduled Scripts and the page, linking to its page', async () => {
    await open();
    expect(readCrumbs(container)).toEqual({
      title: TITLE,
      titleLoading: false,
      parents: [{ label: 'Nightly cleanup', href: SCHEDULE }],
    });
    expect(requests).toContain('scheduleRunCrumbsQuery');
  });

  it("draws a bar for the schedule while it is read, and the title doesn't wait for it", async () => {
    answers.scheduleRunCrumbsQuery = 'pending';
    await open();
    expect(readCrumbs(container)).toEqual({
      title: TITLE,
      titleLoading: false,
      parents: [{ label: '', href: SCHEDULE, loading: true }],
    });
  });

  it('draws a bar while the run is read, before its schedule is known', async () => {
    answers.scheduleRunDetailRelayQuery = 'pending';
    await open();
    expect(readCrumbs(container)).toEqual({
      title: TITLE,
      titleLoading: false,
      parents: [{ label: '', href: routes.scripts.schedules.list, loading: true }],
    });
    expect(requests).not.toContain('scheduleRunCrumbsQuery');
  });

  it('leaves a deleted schedule out, and keeps the title', async () => {
    // React reports the error the level's boundary caught.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answers.scheduleRunCrumbsQuery = {
      data: null,
      errors: [{ message: 'Script schedule not found', path: ['scriptSchedule'], extensions: { code: 'NOT_FOUND' } }],
    };
    await open();
    expect(readCrumbs(container)).toEqual({ title: TITLE, titleLoading: false, parents: [] });
    expect(container.textContent).toContain('exec-1');
  });

  it('leaves the level out when the schedule fails to load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    answers.scheduleRunCrumbsQuery = new Error('Network down');
    await open();
    expect(readCrumbs(container)).toEqual({ title: TITLE, titleLoading: false, parents: [] });
  });

  it('reads no schedule for an id that is no run', async () => {
    answers.scheduleRunDetailRelayQuery = { data: { node: null } };
    await open();
    expect(readCrumbs(container)).toEqual({ title: TITLE, titleLoading: false, parents: [] });
    expect(requests).not.toContain('scheduleRunCrumbsQuery');
  });
});
