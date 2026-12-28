/**
 * The grouped incident's header (RBAC, CU-17tkuw6b73x): Create Ticket files a ticket and needs Manage on Tickets;
 * Resolve and the status moves in the ⋯ menu change the incident and need Manage on Incidents. Without them they are
 * drawn disabled with the reason; with them, as before.
 */
import type { ActionsMenuGroup, PageActionButton } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { useIncidentGroupActions } from './use-incident-group-actions';

const denied = vi.hoisted(() => new Set<string>());
const drawn = vi.hoisted(() => ({ actions: [] as PageActionButton[], menuActions: [] as ActionsMenuGroup[] }));

vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
vi.mock('@flamingo-stack/openframe-frontend-core', async importOriginal => ({
  ...(await importOriginal<object>()),
  TitleBlock: ({ actions, menuActions }: { actions: PageActionButton[]; menuActions?: ActionsMenuGroup[] }) => {
    drawn.actions = actions;
    drawn.menuActions = menuActions ?? [];
    return null;
  },
}));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => vi.fn() }));
vi.mock('./use-incident-group', () => ({
  useIncidentGroup: () => ({ id: 'group-1', insightGroupId: 'raw-group-1', title: 'Disk full', status: 'NEW' }),
}));
vi.mock('./use-incident-lead', () => ({ useIncidentLead: () => null }));
vi.mock('./group-ticket-prefill', () => ({ groupTicketPrefill: () => ({}) }));
vi.mock('../hooks/use-customer-email-menu', () => ({
  useCustomerEmailMenu: () => ({ menuActions: undefined, dialog: null }),
}));
vi.mock('../hooks/use-insurance-report-menu', () => ({
  useInsuranceReportMenu: () => ({ menuActions: undefined, dialog: null }),
}));

import { IncidentGroupHeader } from './incident-group-header';

const actions = {
  acknowledge: vi.fn(),
  requestSnooze: vi.fn(),
  isMutating: false,
} as unknown as ReturnType<typeof useIncidentGroupActions>;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  denied.clear();
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

function render() {
  act(() =>
    root.render(
      <IncidentGroupHeader
        groupId="group-1"
        actions={actions}
        onResolve={vi.fn()}
        onReportDownloaded={vi.fn()}
        onCustomerEmailQueued={vi.fn()}
      />,
    ),
  );
  return {
    header: drawn.actions.map(action => [action.label, action.requires?.met]),
    menu: drawn.menuActions.map(group => group.requires?.met),
  };
}

describe('IncidentGroupHeader', () => {
  it('offers Create Ticket, Resolve and the status moves with Manage on Tickets and Incidents', () => {
    expect(render()).toEqual({
      header: [
        ['Create Ticket', true],
        ['Resolve', true],
      ],
      menu: [true],
    });
  });

  it('draws each disabled with its reason without them', () => {
    denied.add('TICKETS_MANAGE');
    denied.add('INCIDENTS_MANAGE');
    render();
    expect(drawn.actions.map(action => [action.label, action.requires?.reason])).toEqual([
      ['Create Ticket', 'Needs TICKETS_MANAGE'],
      ['Resolve', 'Needs INCIDENTS_MANAGE'],
    ]);
    expect(drawn.actions.every(action => action.requires?.met === false)).toBe(true);
    expect(drawn.menuActions[0]?.requires).toEqual({ met: false, reason: 'Needs INCIDENTS_MANAGE' });
  });
});
