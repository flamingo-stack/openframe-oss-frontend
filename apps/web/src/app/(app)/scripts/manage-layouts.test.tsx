/**
 * RBAC (CU-17tkuw6b73x): the Scripts pages that only change things. A new script and the script editor need Manage on
 * Script library (inside their View gate); Run Script and a schedule's new, edit and devices pages need Manage on
 * Script runs. A role without it reads "Read-only access to …", and the page is not mounted.
 */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RunScriptLayout from './details/run/layout';
import ScriptsEditLayout from './edit/layout';
import ScriptsNewLayout from './new/layout';
import ScheduleDevicesLayout from './schedules/devices/layout';
import EditScheduleLayout from './schedules/edit/layout';
import NewScheduleLayout from './schedules/new/layout';

const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAccessAnswered: () => true,
  usePermissionGate: (permission: string) => (denied.has(permission) ? 'denied' : 'allowed'),
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  denied.clear();
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

const LAYOUTS: Array<[string, (props: { children: ReactNode }) => ReactNode, string, string]> = [
  ['/scripts/new', ScriptsNewLayout, 'SCRIPT_LIBRARY_MANAGE', 'Read-only access to Script library'],
  ['/scripts/edit', ScriptsEditLayout, 'SCRIPT_LIBRARY_MANAGE', 'Read-only access to Script library'],
  ['/scripts/details/run', RunScriptLayout, 'SCRIPT_RUNS_MANAGE', 'Read-only access to Script runs'],
  ['/scripts/schedules/new', NewScheduleLayout, 'SCRIPT_RUNS_MANAGE', 'Read-only access to Script runs'],
  ['/scripts/schedules/edit', EditScheduleLayout, 'SCRIPT_RUNS_MANAGE', 'Read-only access to Script runs'],
  ['/scripts/schedules/devices', ScheduleDevicesLayout, 'SCRIPT_RUNS_MANAGE', 'Read-only access to Script runs'],
];

describe.each(LAYOUTS)('%s', (_route, Layout, permission, message) => {
  const render = () =>
    act(() =>
      root.render(
        <Layout>
          <p>Scripts form</p>
        </Layout>,
      ),
    );

  it(`mounts the page for a role with ${permission}`, () => {
    render();
    expect(container.textContent).toBe('Scripts form');
  });

  it(`shows the access message without ${permission}, and does not mount the page`, () => {
    denied.add(permission);
    render();
    expect(container.textContent).toContain(message);
    expect(container.textContent).not.toContain('Scripts form');
  });
});
