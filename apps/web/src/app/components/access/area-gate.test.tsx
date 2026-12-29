/**
 * The page gate of an area (RBAC, CU-17tkuw6b73x): an area's pages for someone with its View, an access message for
 * anyone else (never an error), and the page's own loading state until `/me` answers, without mounting it again after.
 * The gate of the pages the backend keeps to the Owner and Admins (Fleet) works the same way, with the role's own
 * message; the MeshCentral pages ask View and then Manage on Remote sessions.
 */
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_ROLE_RESTRICTED_TITLE } from '@/lib/access';
import { AdminRoleGate } from './admin-role-gate';
import { AreaGate } from './area-gate';
import { RemoteToolsGate } from './remote-tools-gate';
import { ViewGate } from './view-gate';

const access = vi.hoisted(() => ({
  gate: 'loading' as 'loading' | 'allowed' | 'denied',
  /** `/me` has answered: a gate still loading waits for the `roles` flag alone. */
  answered: false,
  asked: [] as string[],
  role: 'loading' as 'loading' | 'allowed' | 'denied',
  /** Set, a person with roles on who lacks these: each permission answers on its own instead of `gate`. */
  lacks: null as string[] | null,
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAccessAnswered: () => access.answered,
  usePermissionGate: (permission: string) => {
    access.asked.push(permission);
    if (access.lacks) return access.lacks.includes(permission) ? 'denied' : 'allowed';
    return access.gate;
  },
  usePermissionLookup: () => (permission: string) => {
    access.asked.push(permission);
    return access.gate;
  },
  useAdminRoleGate: () => access.role,
}));

/** The gated page: whether it draws in a loading scope, and how often it was mounted. */
const mounted = vi.fn();
function Page({ name }: { name: string }) {
  useEffect(() => {
    mounted();
  }, []);
  return <p>{useLoadingScope() ? `${name}, loading` : name}</p>;
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  access.asked = [];
  access.answered = false;
  access.lacks = null;
  mounted.mockClear();
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

function renderGate(gate: typeof access.gate) {
  access.gate = gate;
  act(() =>
    root.render(
      <AreaGate permission="DEVICES_VIEW">
        <Page name="Devices page" />
      </AreaGate>,
    ),
  );
}

describe('AreaGate', () => {
  it('draws the page in its loading form until /me answers, and does not mount it again once allowed', () => {
    renderGate('loading');
    expect(access.asked).toContain('DEVICES_VIEW');
    expect(container.textContent).toBe('Devices page, loading');

    access.answered = true;
    renderGate('allowed');
    expect(container.textContent).toBe('Devices page');
    expect(mounted).toHaveBeenCalledOnce();
  });

  it('draws nothing for someone /me lists without it while the flag is read: the page would send refused requests', () => {
    access.answered = true;
    renderGate('loading');
    expect(container.textContent).toBe('');
    expect(mounted).not.toHaveBeenCalled();
  });

  it('shows the area to someone with its View', () => {
    renderGate('allowed');
    expect(container.textContent).toBe('Devices page');
  });

  it('shows an access message naming the area and the level, not the page', () => {
    renderGate('denied');
    expect(container.textContent).not.toContain('Devices page');
    expect(container.querySelector('h1')?.textContent).toBe('No access to Devices');
    expect(container.textContent).toContain('Your role does not include View on Devices. Ask your administrator');
    expect(container.querySelector('a')?.textContent).toBe('Go to home');
  });

  it('on a page that only changes things, tells someone with View that the area is read-only for them', () => {
    access.gate = 'denied';
    act(() =>
      root.render(
        <AreaGate permission="DEVICES_MANAGE">
          <p>Add Device</p>
        </AreaGate>,
      ),
    );
    expect(access.asked).toContain('DEVICES_MANAGE');
    expect(container.textContent).not.toContain('Add Device');
    expect(container.querySelector('h1')?.textContent).toBe('Read-only access to Devices');
    expect(container.textContent).toContain('Your role does not include Manage on Devices.');
  });
});

describe('AdminRoleGate', () => {
  function renderRoleGate(role: typeof access.role) {
    access.role = role;
    act(() =>
      root.render(
        <AdminRoleGate>
          <Page name="Policy page" />
        </AdminRoleGate>,
      ),
    );
  }

  it('draws the page in its loading form until the role is known, then live for the Owner and Admins', () => {
    renderRoleGate('loading');
    expect(container.textContent).toBe('Policy page, loading');
    renderRoleGate('allowed');
    expect(container.textContent).toBe('Policy page');
  });

  it('tells any other role the page is for the Owner and Admins', () => {
    renderRoleGate('denied');
    expect(container.textContent).not.toContain('Policy page');
    expect(container.querySelector('h1')?.textContent).toBe(ADMIN_ROLE_RESTRICTED_TITLE);
    expect(container.querySelector('a')?.textContent).toBe('Go to home');
  });
});

describe('RemoteToolsGate', () => {
  function renderToolsGate(lacks: string[] | null) {
    access.gate = 'loading';
    access.lacks = lacks;
    act(() =>
      root.render(
        <RemoteToolsGate>
          <Page name="Remote desktop" />
        </RemoteToolsGate>,
      ),
    );
  }

  it('tells the page it is still loading, so it opens no tunnel, then draws it with Manage, mounted once', () => {
    renderToolsGate(null);
    expect(container.textContent).toBe('Remote desktop, loading');
    renderToolsGate([]);
    expect(container.textContent).toBe('Remote desktop');
    expect(mounted).toHaveBeenCalledTimes(1);
  });

  it('says read-only access to someone with View alone', () => {
    renderToolsGate(['REMOTE_SESSIONS_MANAGE']);
    expect(container.textContent).not.toContain('Remote desktop');
    expect(container.querySelector('h1')?.textContent).toBe('Read-only access to Remote sessions');
    expect(container.textContent).toContain('Your role does not include Manage on Remote sessions');
  });

  it('says no access to someone without View', () => {
    renderToolsGate(['REMOTE_SESSIONS_VIEW', 'REMOTE_SESSIONS_MANAGE']);
    expect(container.textContent).not.toContain('Remote desktop');
    expect(container.querySelector('h1')?.textContent).toBe('No access to Remote sessions');
  });
});

describe("ViewGate: a tab over another area's data", () => {
  const renderPanel = (gate: typeof access.gate, permission: 'TICKETS_VIEW' | undefined = 'TICKETS_VIEW') => {
    access.gate = gate;
    act(() =>
      root.render(
        <ViewGate permission={permission}>
          <Page name="Tickets" />
        </ViewGate>,
      ),
    );
    return container.textContent;
  };

  it('draws the panel loading until the answer, then live, mounted once', () => {
    expect(renderPanel('loading')).toBe('Tickets, loading');
    access.answered = true;
    expect(renderPanel('allowed')).toBe('Tickets');
    expect(access.asked).toContain('TICKETS_VIEW');
    expect(mounted).toHaveBeenCalledTimes(1);
  });

  it('draws nothing, and no message either, without the View or while only the roles flag is out', () => {
    access.answered = true;
    expect(renderPanel('denied')).toBe('');
    expect(renderPanel('loading')).toBe('');
    expect(mounted).not.toHaveBeenCalled();
  });

  it('asks for nothing where the tab needs no more than its page', () => {
    act(() =>
      root.render(
        <ViewGate permission={undefined}>
          <Page name="Details" />
        </ViewGate>,
      ),
    );
    expect(container.textContent).toBe('Details');
    expect(access.asked).toEqual([]);
  });
});
