/**
 * A policy's or a query's page whose record failed to load or is not there (CU-17tkuw6egnj): the error card under the
 * page's title ("Policy", "Query"), so the column's header keeps the section as a link back to its list and draws the
 * page's crumb after it. Over the real page views and the real core `PageLayout`, with the record reads mocked.
 */

import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { routes } from '@/lib/routes';

const record = vi.hoisted(() => ({
  policy: { policyDetails: null as unknown, isLoading: false, error: null as string | null },
  query: { queryDetails: null as unknown, isLoading: false, error: null as string | null },
}));

/** Every fallback a `useSafeBack` on the page was given: where its Back goes when nothing is behind. */
const safeBack = vi.hoisted(() => ({ fallbacks: [] as string[] }));

function Nothing() {
  return null;
}

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => '/monitoring/policy',
  useSearchParams: () => new URLSearchParams('id=999999'),
}));
vi.mock('@/app/hooks/use-safe-back', () => ({
  useSafeBack: (fallback: string) => {
    safeBack.fallbacks.push(fallback);
    return () => {};
  },
}));
vi.mock('@/app/(app)/mingo/context/use-track-open-view', () => ({ useTrackOpenView: () => undefined }));
// Nothing of these is under test here: the SQL editor is Monaco, the rest read the network.
vi.mock('@/app/(app)/scripts/shared/components/script-editor', () => ({ ScriptEditor: Nothing }));
vi.mock('./components/test-query-section', () => ({ TestQuerySection: Nothing }));
vi.mock('./components/confirm-delete-monitoring-modal', () => ({ ConfirmDeleteMonitoringModal: Nothing }));
vi.mock('./hooks/use-policies', () => ({ usePolicies: () => ({ deletePolicy: () => {}, isDeleting: false }) }));
vi.mock('./hooks/use-queries', () => ({ useQueries: () => ({ deleteQuery: () => {}, isDeleting: false }) }));
vi.mock('./policy/hooks/use-policy-details', () => ({ usePolicyDetails: () => record.policy }));
vi.mock('./policy/hooks/use-policy-devices', () => ({ usePolicyDevices: () => ({ devices: [], isLoading: false }) }));
vi.mock('./policy/components/policy-devices-table', () => ({ PolicyDevicesTable: Nothing }));
vi.mock('./query/hooks/use-query-details', () => ({ useQueryDetails: () => record.query }));
vi.mock('./query/hooks/use-query-report', () => ({ useQueryReport: () => ({ rows: [], isLoading: false }) }));
vi.mock('./query/components/query-devices-table', () => ({ QueryDevicesTable: Nothing }));

import { PolicyDetailsView } from './policy/components/policy-details-view';
import { QueryDetailsView } from './query/components/query-details-view';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  safeBack.fallbacks = [];
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(view: ReactNode) {
  act(() => root.render(<InColumn>{view}</InColumn>));
}

describe("a policy's page that failed to load (CU-17tkuw6egnj)", () => {
  const policies = routes.monitoring.root({ tab: 'policies' });

  it('the error under "Policy": the header keeps the section and its crumb, Back to the policies', () => {
    record.policy = { policyDetails: null, isLoading: false, error: 'Resource Not Found' };
    render(<PolicyDetailsView policyId="999999" />);
    expect(readCrumbs(container)).toEqual({ title: 'Policy', titleLoading: false, parents: [] });
    expect(container.textContent).toContain('Error loading policy: Resource Not Found');
    expect(new Set(safeBack.fallbacks)).toEqual(new Set([policies]));
  });

  it('a policy that is not there: "Policy not found" under "Policy"', () => {
    record.policy = { policyDetails: null, isLoading: false, error: null };
    render(<PolicyDetailsView policyId="999999" />);
    expect(readCrumbs(container)).toEqual({ title: 'Policy', titleLoading: false, parents: [] });
    expect(container.textContent).toContain('Policy not found');
    expect(new Set(safeBack.fallbacks)).toEqual(new Set([policies]));
  });
});

describe("a query's page that failed to load (CU-17tkuw6egnj)", () => {
  const queries = routes.monitoring.root({ tab: 'queries' });

  it('the error under "Query": the header keeps the section and its crumb, Back to the queries', () => {
    record.query = { queryDetails: null, isLoading: false, error: 'Resource Not Found' };
    render(<QueryDetailsView queryId="999999" />);
    expect(readCrumbs(container)).toEqual({ title: 'Query', titleLoading: false, parents: [] });
    expect(container.textContent).toContain('Error loading query: Resource Not Found');
    expect(new Set(safeBack.fallbacks)).toEqual(new Set([queries]));
  });

  it('a query that is not there: "Query not found" under "Query"', () => {
    record.query = { queryDetails: null, isLoading: false, error: null };
    render(<QueryDetailsView queryId="999999" />);
    expect(readCrumbs(container)).toEqual({ title: 'Query', titleLoading: false, parents: [] });
    expect(container.textContent).toContain('Query not found');
    expect(new Set(safeBack.fallbacks)).toEqual(new Set([queries]));
  });
});
