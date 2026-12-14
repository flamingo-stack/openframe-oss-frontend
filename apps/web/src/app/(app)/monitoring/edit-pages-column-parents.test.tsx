/**
 * The header breadcrumbs of Edit Policy and Edit Query (CU-17tkuw6dnq7): the record's own page above the form, named
 * as that page titles itself (the record's name); a bar while it is read. New Policy and New Query have no level. A
 * record that failed to load keeps "Edit" after the section (CU-17tkuw6egnj).
 */

import { useHandColumnBack } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { routes } from '@/lib/routes';

const record = vi.hoisted(() => ({
  policy: { policyDetails: null as unknown, isLoading: false, error: null as string | null },
  query: { queryDetails: null as unknown, isLoading: false, error: null as string | null },
}));

type Back = { label?: string; onClick: () => void } | undefined;

// Hands its Back and title to the column's header, as the real one's `TitleBlock` does: in a loading scope (the page's
// `LoadingWhen`, real here) a title read as '' is loading. A declaration, not imported in the factories: the lib's
// navigation module imports its own `components/ui`.
function PageLayoutMock({ children, title, backButton }: { children?: ReactNode; title?: string; backButton?: Back }) {
  const scoped = useLoadingScope();
  useHandColumnBack(backButton, { title, loading: scoped && title === '' });
  return <div>{children}</div>;
}

function Nothing() {
  return null;
}

function Passthrough({ children }: { children?: ReactNode }) {
  return <>{children}</>;
}

vi.mock('@flamingo-stack/openframe-frontend-core', () => ({
  Input: Nothing,
  Label: Nothing,
  LoadError: Nothing,
  NotFoundError: Nothing,
  PageLayout: PageLayoutMock,
  Select: Passthrough,
  SelectContent: Passthrough,
  SelectItem: Nothing,
  SelectTrigger: Passthrough,
  SelectValue: Nothing,
  Textarea: Nothing,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast: () => {} }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, replace: () => {} }) }));
vi.mock('@/app/components/shared/device-selector/device-picker', () => ({
  DEVICE_PICKER_TABLE_KEY: { policy: 'policy', query: 'query' },
  DevicePicker: Nothing,
}));
vi.mock('@/app/hooks/use-safe-back', () => ({ safeBackOrReplace: () => {}, useSafeBack: () => () => {} }));
vi.mock('@/app/(app)/devices/utils/device-action-utils', () => ({ getFleetHostId: () => undefined }));
vi.mock('@/app/(app)/scripts/shared/components/script-editor', () => ({ ScriptEditor: Nothing }));
vi.mock('./components/test-query-section', () => ({ TestQuerySection: Nothing }));
vi.mock('./hooks/use-policies', () => ({
  usePolicies: () => ({ createPolicy: () => {}, isCreating: false, updatePolicy: () => {}, isUpdating: false }),
}));
vi.mock('./hooks/use-queries', () => ({
  useQueries: () => ({ createQuery: () => {}, isCreating: false, updateQuery: () => {}, isUpdating: false }),
}));
vi.mock('./policy/hooks/use-policy-details', () => ({ usePolicyDetails: () => record.policy }));
vi.mock('./policy/hooks/use-policy-devices', () => ({ usePolicyDevices: () => ({ devices: [], isLoading: false }) }));
vi.mock('./policy/hooks/use-policy-hosts', () => ({
  usePolicyHosts: () => ({ hosts: [], isLoading: false }),
  useReplacePolicyHosts: () => ({ isPending: false, mutateAsync: async () => {} }),
}));
vi.mock('./query/hooks/use-query-details', () => ({ useQueryDetails: () => record.query }));
vi.mock('./query/hooks/use-query-hosts', () => ({
  useQueryHosts: () => ({ hosts: [], isLoading: false }),
  useReplaceQueryHosts: () => ({ isPending: false, mutateAsync: async () => {} }),
}));

import { EditPolicyPage } from './policy/components/edit-policy-page';
import { EditQueryPage } from './query/components/edit-query-page';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  record.policy = {
    policyDetails: { id: 42, name: 'Disk encryption', description: '', query: 'SELECT 1;' },
    isLoading: false,
    error: null,
  };
  record.query = {
    queryDetails: { id: 7, name: 'Installed apps', description: '', query: 'SELECT 1;', interval: 3600 },
    isLoading: false,
    error: null,
  };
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

describe('Edit Policy header breadcrumbs (CU-17tkuw6dnq7)', () => {
  it('the policy by its name, then "Edit" (the page title would repeat it)', () => {
    render(<EditPolicyPage policyId="42" />);
    expect(readCrumbs(container)).toEqual({
      title: 'Edit',
      titleLoading: false,
      parents: [{ label: 'Disk encryption', href: routes.monitoring.policy(42) }],
    });
  });

  it('a bar while the policy is read', () => {
    record.policy = { policyDetails: null, isLoading: true, error: null };
    render(<EditPolicyPage policyId="42" />);
    expect(readCrumbs(container)?.parents).toEqual([{ label: '', href: routes.monitoring.policy(42), loading: true }]);
  });

  it('a policy that failed to load: "Edit" after the section, the level it could not read left out (CU-17tkuw6egnj)', () => {
    record.policy = { policyDetails: null, isLoading: false, error: 'Resource Not Found' };
    render(<EditPolicyPage policyId="999999" />);
    expect(readCrumbs(container)).toEqual({ title: 'Edit', titleLoading: false, parents: [] });
  });

  it('a policy that is not there: "Edit" after the section (CU-17tkuw6egnj)', () => {
    record.policy = { policyDetails: null, isLoading: false, error: null };
    render(<EditPolicyPage policyId="999999" />);
    expect(readCrumbs(container)).toEqual({ title: 'Edit', titleLoading: false, parents: [] });
  });

  it('New Policy has no level', () => {
    render(<EditPolicyPage policyId={null} />);
    expect(readCrumbs(container)).toEqual({ title: 'New Policy', titleLoading: false, parents: [] });
  });
});

describe('Edit Query header breadcrumbs (CU-17tkuw6dnq7)', () => {
  it('the query by its name, then "Edit" (the page title would repeat it)', () => {
    render(<EditQueryPage queryId="7" />);
    expect(readCrumbs(container)).toEqual({
      title: 'Edit',
      titleLoading: false,
      parents: [{ label: 'Installed apps', href: routes.monitoring.query(7) }],
    });
  });

  it('a bar while the query is read', () => {
    record.query = { queryDetails: null, isLoading: true, error: null };
    render(<EditQueryPage queryId="7" />);
    expect(readCrumbs(container)?.parents).toEqual([{ label: '', href: routes.monitoring.query(7), loading: true }]);
  });

  it('a query that failed to load: "Edit" after the section, the level it could not read left out (CU-17tkuw6egnj)', () => {
    record.query = { queryDetails: null, isLoading: false, error: 'Resource Not Found' };
    render(<EditQueryPage queryId="999999" />);
    expect(readCrumbs(container)).toEqual({ title: 'Edit', titleLoading: false, parents: [] });
  });

  it('a query that is not there: "Edit" after the section (CU-17tkuw6egnj)', () => {
    record.query = { queryDetails: null, isLoading: false, error: null };
    render(<EditQueryPage queryId="999999" />);
    expect(readCrumbs(container)).toEqual({ title: 'Edit', titleLoading: false, parents: [] });
  });

  it('New Query has no level', () => {
    render(<EditQueryPage queryId={null} />);
    expect(readCrumbs(container)).toEqual({ title: 'New Query', titleLoading: false, parents: [] });
  });
});
