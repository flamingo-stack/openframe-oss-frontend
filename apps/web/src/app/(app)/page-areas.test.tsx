/**
 * RBAC (CU-17tkuw6b73x): the permission each of these routes asks for (`AreaGate` in its `layout.tsx`), as the backend
 * checks the page's reads. These are the pages whose area is not the one of the address they sit under.
 */
import { act, type ComponentType, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { Permission } from '@/lib/access';
import ApprovalsLayout from './approvals/layout';
import PossibleDuplicatesLayout from './customers/duplicates/layout';
import CustomerGroupLayout from './customers/group/layout';
import RemoteSessionRecordingLayout from './devices/details/remote-session/layout';
import RemoteSessionsLayout from './devices/remote-sessions/layout';
import AuditEventLayout from './logs-page/audit-event/layout';
import MingoArchiveLayout from './mingo/archive/layout';
import MingoChatLayout from './mingo/chat/layout';
import RolesLayout from './settings/roles/layout';
import UsersLayout from './users/layout';

vi.mock('@/app/components/access/area-gate', () => ({
  AreaGate: ({ permission, children }: { permission: Permission; children: ReactNode }) => (
    <div data-needs={permission}>{children}</div>
  ),
}));

describe('page gates', () => {
  it.each<[string, Permission, ComponentType<{ children: ReactNode }>]>([
    // A customer's people, whoever the directory is: the backend reads them under Customers.
    ['/users', 'CUSTOMERS_VIEW', UsersLayout],
    ['/customers/group', 'CLOUD_TENANTS_VIEW', CustomerGroupLayout],
    ['/customers/duplicates', 'CLOUD_TENANTS_VIEW', PossibleDuplicatesLayout],
    ['/devices/remote-sessions', 'REMOTE_SESSIONS_VIEW', RemoteSessionsLayout],
    ['/devices/details/remote-session', 'REMOTE_SESSIONS_VIEW', RemoteSessionRecordingLayout],
    ['/logs-page/audit-event', 'AUDIT_LOG_VIEW', AuditEventLayout],
    ['/settings/roles', 'USERS_AND_ROLES_VIEW', RolesLayout],
    // The chat's pages: Mingo's home, `/mingo`, is everyone's landing page and has no gate.
    ['/mingo/chat', 'MINGO_VIEW', MingoChatLayout],
    ['/mingo/archive', 'MINGO_VIEW', MingoArchiveLayout],
    ['/approvals', 'MINGO_VIEW', ApprovalsLayout],
  ])('%s needs %s', (_route, permission, Layout) => {
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() =>
      root.render(
        <Layout>
          <p>page</p>
        </Layout>,
      ),
    );
    expect(container.querySelector('[data-needs]')?.getAttribute('data-needs')).toBe(permission);
    expect(container.textContent).toBe('page');
    act(() => root.unmount());
  });
});
