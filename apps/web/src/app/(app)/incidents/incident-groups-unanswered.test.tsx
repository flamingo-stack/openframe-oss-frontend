/**
 * `incident-groups` picks between two Incidents lists and is not on in every environment. Until it answers, the page and
 * a device's Incidents tab draw only what both lists have: nothing is drawn that then goes, whichever way it answers.
 *
 * The rows never arrive here: every list stays in its loading form, so the forms before and after the answer compare.
 */

import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gridLoadingHeaderCells, stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const env = vi.hoisted(() => ({ reads: 0 }));

vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isSaasTenantMode: () => true,
}));
vi.mock('react-relay', async importOriginal => {
  const never = new Promise(() => undefined);
  const environment = {};
  const commit = () => undefined;
  return {
    ...(await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>()),
    graphql: () => ({}),
    // A `store-only` read (a funnel's options, `useNonSuspendingQuery`) never suspends in Relay: it reads what the store
    // has, here nothing. Every other read is a request for rows, and never answers.
    useLazyLoadQuery: (_query: unknown, _variables: unknown, options?: { fetchPolicy?: string }) => {
      if (options?.fetchPolicy === 'store-only') return {};
      env.reads += 1;
      throw never;
    },
    useMutation: () => [commit, false],
    useRelayEnvironment: () => environment,
  };
});
vi.mock('next/navigation', () => {
  const router = { push: () => undefined, replace: () => undefined };
  return {
    useRouter: () => router,
    usePathname: () => window.location.pathname,
    useSearchParams: () => new URLSearchParams(window.location.search),
    notFound: () => {
      throw new Error('not found');
    },
  };
});
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
// Who may see and change this is not what this file is about: roles off, as every environment is today.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
// The agents' marks are drawn from their server identities, provided at the app's root: a stand-in here.
vi.mock('@flamingo-stack/openframe-frontend-core/components', async importOriginal => ({
  ...(await importOriginal<object>()),
  AgentMark: () => <span data-mingo-mark />,
}));
// What a row's Mingo button reads is not this test's.
vi.mock('./hooks/use-fix-with-mingo', () => {
  const mingo = {};
  return { useFixWithMingo: () => mingo, mingoActionFor: () => undefined };
});
// A row's assignee picker reads the people it offers: a stand-in in both lists.
vi.mock('./components/incident-assignee', () => ({ IncidentAssignee: () => <span data-assignee /> }));
vi.mock('./groups/incident-group-assignee', () => ({ IncidentGroupAssignee: () => <span data-assignee /> }));

import { IncidentsTab } from '../devices/components/tabs/incidents-tab';
import type { Device } from '../devices/types/device.types';
import IncidentsPage from './page';

let container: HTMLDivElement;
let root: Root;

const answer = (grouped: boolean) =>
  act(() =>
    useFeatureFlagsStore.getState().setFlags([
      { name: 'insights', enabled: true },
      { name: 'data-table-grid', enabled: true },
      { name: 'incident-groups', enabled: grouped },
    ]),
  );

/** A row's "…": the same button in both lists, under each one's own accessible name. */
const ROW_MENU = new Set(['More actions', 'Incident actions']);

/** Every control the form draws, by its accessible name. */
function controls(): string[] {
  const names = [...container.querySelectorAll('button, input')]
    .map(
      element =>
        element.getAttribute('aria-label') || element.getAttribute('placeholder') || element.textContent?.trim() || '',
    )
    .map(name => (ROW_MENU.has(name) ? '…' : name));
  return [...new Set(names.filter(Boolean))].sort();
}

const columnCount = () => gridLoadingHeaderCells(container).length;

/** Draws the form in each state of the flag, each from a fresh mount as a reload does. */
function forms(element: () => ReactElement) {
  const draw = (grouped?: boolean) => {
    act(() => root.unmount());
    root = createRoot(container);
    useFeatureFlagsStore.getState().reset();
    act(() => root.render(element()));
    if (grouped !== undefined) answer(grouped);
    const text = container.textContent ?? '';
    // An error card would pass for a form with nothing extra in it.
    expect(text).not.toContain('Loading Error');
    // The page title's box: not an `h1` in a loading scope.
    const heading = container.querySelector('.text-h2');
    return { controls: controls(), columns: columnCount(), text, heading: heading?.textContent };
  };
  return { unanswered: draw(), perFinding: draw(false), grouped: draw(true) };
}

beforeEach(() => {
  stubLayoutApis();
  env.reads = 0;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.getState().reset();
});

describe('the Incidents page before incident-groups answers', () => {
  it.each(['current', 'snoozed', 'archived'])('draws only what both lists have on the %s tab', tab => {
    window.history.replaceState(null, '', `/incidents?tab=${tab}`);
    const { unanswered, perFinding, grouped } = forms(() => <IncidentsPage />);

    expect(unanswered.columns).toBeGreaterThan(0);
    expect(perFinding.controls).toEqual(expect.arrayContaining(unanswered.controls));
    expect(grouped.controls).toEqual(expect.arrayContaining(unanswered.controls));
    expect(unanswered.columns).toBeLessThanOrEqual(Math.min(perFinding.columns, grouped.columns));
  });

  it('leaves out the search field, which only the per-finding list has', () => {
    window.history.replaceState(null, '', '/incidents');
    const { unanswered, perFinding, grouped } = forms(() => <IncidentsPage />);

    expect(perFinding.controls).toContain('Search for Incidents');
    expect(unanswered.controls).not.toContain('Search for Incidents');
    expect(grouped.controls).not.toContain('Search for Incidents');
  });

  it('names the tab only where both lists give it the same title', () => {
    window.history.replaceState(null, '', '/incidents?tab=archived');
    const archived = forms(() => <IncidentsPage />);
    window.history.replaceState(null, '', '/incidents');
    const current = forms(() => <IncidentsPage />);

    // The row is there with a bar in it: without the row the table would start higher, then move down.
    expect(archived.unanswered.heading).toBe('');
    expect(archived.unanswered.text).not.toMatch(/Archived Incidents|Resolved Incidents/);
    expect(current.unanswered.heading).toBe('Current Incidents');
  });

  it('asks for no rows until the flag answers', () => {
    window.history.replaceState(null, '', '/incidents');
    act(() => root.render(<IncidentsPage />));

    expect(env.reads).toBe(0);
    answer(true);
    expect(env.reads).toBeGreaterThan(0);
  });
});

describe("a device's Incidents tab before incident-groups answers", () => {
  it('draws only what both lists have', () => {
    window.history.replaceState(null, '', '/devices/details?id=dev-1&tab=incidents');
    const { unanswered, perFinding, grouped } = forms(() => <IncidentsTab device={{ machineId: 'm-1' } as Device} />);

    expect(unanswered.columns).toBeGreaterThan(0);
    expect(perFinding.controls).toContain('Search for Incidents');
    expect(unanswered.controls).not.toContain('Search for Incidents');
    expect(perFinding.controls).toEqual(expect.arrayContaining(unanswered.controls));
    expect(grouped.controls).toEqual(expect.arrayContaining(unanswered.controls));
    expect(unanswered.columns).toBeLessThanOrEqual(Math.min(perFinding.columns, grouped.columns));
  });
});
