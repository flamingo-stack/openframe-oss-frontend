/**
 * The Email to ticket routes the backend keeps in Settings (RBAC), inside the area's own Tickets View gate: a mailbox's
 * page needs Settings View, connecting and editing one Settings Manage. Denied, each shows the access message and does
 * not mount its page, so no refused read or write is sent.
 */
import { act, type ComponentType, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const access = vi.hoisted(() => ({ gate: 'allowed' as 'loading' | 'allowed' | 'denied', asked: [] as string[] }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAccessAnswered: () => true,
  usePermissionGate: (permission: string) => {
    access.asked.push(permission);
    return access.gate;
  },
}));

import MailboxDetailsLayout from './details/layout';
import EditMailboxLayout from './edit/layout';
import NewMailboxLayout from './new/layout';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  access.asked = [];
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(Layout: ComponentType<{ children: ReactNode }>, gate: typeof access.gate) {
  access.gate = gate;
  act(() =>
    root.render(
      <Layout>
        <p>the page</p>
      </Layout>,
    ),
  );
  return container.textContent;
}

describe.each([
  ['a mailbox (details)', MailboxDetailsLayout, 'SETTINGS_VIEW', 'No access to Settings'],
  ['Connect mailbox (new)', NewMailboxLayout, 'SETTINGS_MANAGE', 'Read-only access to Settings'],
  ['Edit Mailbox (edit)', EditMailboxLayout, 'SETTINGS_MANAGE', 'Read-only access to Settings'],
] as const)('%s', (_, Layout, permission, title) => {
  it(`denied without ${permission}: the access message, the page not mounted`, () => {
    expect(render(Layout, 'denied')).not.toContain('the page');
    expect(access.asked).toContain(permission);
    expect(container.querySelector('h1')?.textContent).toBe(title);
  });

  it(`with ${permission}: the page`, () => {
    expect(render(Layout, 'allowed')).toBe('the page');
  });
});
