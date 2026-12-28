/**
 * RBAC (CU-17tkuw6b73x): Logs is open to every staff member, the tabs beside it are not: the Audit log needs View on the
 * Audit log, Access changes View on Cloud tenants. Which tabs the flags give is `logs-page-tabs.test.tsx`'s.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

// The real permission gates over a person whose `/me` the test sets.
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
// The modules under the page carry Relay tags, which need the Babel transform vitest does not run.
vi.mock('react-relay', async importOriginal => ({ ...(await importOriginal<object>()), graphql: () => ({}) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('../cloud-tenant-management/components/shared/use-tenant-management-gate', () => ({
  useClientIdentityGate: () => 'on',
}));
vi.mock('@/app/hooks/use-table-layout', () => ({ useTableGridGate: () => 'on' }));
vi.mock('./access-changes/components/access-changes-list', () => ({
  ACCESS_CHANGES_SUBTITLE: '',
  AccessChangesList: () => <output>access changes</output>,
}));
vi.mock('./audit/components/audit-log-list', () => ({ AuditLogList: () => <output>audit log</output> }));
vi.mock('./components/logs-table', () => ({
  LOGS_TABLE_PARAM_SCHEMA: {},
  LogsTable: () => <output>logs</output>,
}));

import Logs from './page';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  person.me = everythingBut();
  useFeatureFlagsStore.setState({ flags: { roles: true, 'audit-log': true }, isLoaded: true });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.getState().reset();
  window.history.replaceState(null, '', '/');
  window.__ENV = { NODE_ENV: 'test' };
});

function openAs(me: TestPerson['me'], tab: string) {
  window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'saas-tenant' };
  window.history.replaceState(null, '', `/logs-page?tab=${tab}`);
  person.me = me;
  act(() => root.render(<Logs key={tab} />));
  return container.querySelector('output')?.textContent;
}

describe('the tabs beside Logs by permission', () => {
  it('opens each for a person with its View', () => {
    expect(openAs(everythingBut(), 'audit')).toBe('audit log');
    expect(openAs(everythingBut(), 'access-changes')).toBe('access changes');
  });

  it('opens Logs in place of the one a person may not see, and keeps the other', () => {
    expect(openAs(everythingBut('AUDIT_LOG_VIEW'), 'audit')).toBe('logs');
    expect(openAs(everythingBut('AUDIT_LOG_VIEW'), 'access-changes')).toBe('access changes');
    expect(openAs(everythingBut('CLOUD_TENANTS_VIEW'), 'access-changes')).toBe('logs');
    expect(openAs(everythingBut('CLOUD_TENANTS_VIEW'), 'audit')).toBe('audit log');
  });

  it('is Logs alone, with no tab bar, for a person with neither', () => {
    expect(openAs({ permissions: [] }, 'logs')).toBe('logs');
    expect(container.textContent).not.toContain('Audit log');
    expect(container.textContent).not.toContain('Access changes');
  });
});
