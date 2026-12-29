/**
 * The Tickets list's and board's header actions (RBAC, CU-17tkuw6b73x): without Manage on Tickets, New Ticket, its
 * Generate with AI half, Edit Statuses and Archive Resolved Tickets carry the unmet requirement (the lib draws them
 * disabled with the reason) and no lane offers to archive; Tickets Archive only reads. With it, nothing changes. What
 * the archive takes and its dialog states: `archive-resolved.test.tsx`.
 */
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { useTicketsActions } from './use-tickets-actions';

const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionGate: (permission: string) => (denied.has(permission) ? 'denied' : 'allowed'),
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('./use-archive-resolved-mutation', () => ({
  useArchiveResolvedMutation: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('./use-resolved-count', () => ({ useResolvedCount: () => ({ isFetching: false, isError: false }) }));
vi.mock('./use-ticket-statistics', () => ({ useTicketStatistics: () => ({ resolvedCount: 3 }) }));
// A mounted chat to receive Generate with AI: only the requirement can make it inert.
vi.mock('@/app/(app)/mingo/stores/mingo-launcher-store', () => ({
  useMingoLauncherStore: (select: (state: object) => unknown) =>
    select({ dockMounted: true, startIntentChat: vi.fn() }),
}));

afterEach(() => {
  unmountAll();
  denied.clear();
});

type Actions = ReturnType<typeof useTicketsActions>;

function read(params: Partial<Parameters<typeof useTicketsActions>[0]> = {}): Actions {
  let result: Actions | undefined;
  function Harness() {
    result = useTicketsActions({ isLoading: false, resolvedStatusId: 's-resolved', ...params });
    return null;
  }
  act(() => void mount(<Harness />));
  return result as Actions;
}

const NEEDS = { met: false, reason: 'Needs TICKETS_MANAGE' };
const menuRequires = (actions: Actions) =>
  actions.menuActions[0]?.items.map(item => [item.label, item.requires?.met ?? 'none']);

describe('useTicketsActions', () => {
  it('requires Manage on Tickets for every change, and offers no lane archive without it', () => {
    denied.add('TICKETS_MANAGE');
    const actions = read();
    expect(actions.actions.map(action => [action.label, action.requires])).toEqual([['New Ticket', NEEDS]]);
    expect(actions.actions[0]?.iconAction?.disabled).toBe(true);
    expect(menuRequires(actions)).toEqual([
      ['Edit Statuses', false],
      ['Tickets Archive', 'none'],
      ['Archive Resolved Tickets', false],
    ]);
    expect(actions.canArchiveResolved).toBe(false);
    expect(actions.manageTickets).toEqual(NEEDS);
  });

  it('gives the missing permission, not the search, as the reason: clearing the search would not help', () => {
    denied.add('TICKETS_MANAGE');
    const row = read({ isSearching: true }).menuActions[0]?.items.find(item => item.id === 'archive-resolved');
    expect(row?.requires).toEqual(NEEDS);
  });

  it('leaves every action as it was with Manage', () => {
    const actions = read();
    expect(actions.actions[0]?.requires?.met).toBe(true);
    expect(actions.actions[0]?.iconAction?.disabled).toBe(false);
    expect(menuRequires(actions)).toEqual([
      ['Edit Statuses', true],
      ['Tickets Archive', 'none'],
      ['Archive Resolved Tickets', true],
    ]);
    expect(actions.canArchiveResolved).toBe(true);
  });

  it('has no Generate with AI beside New Ticket without Mingo', () => {
    denied.add('MINGO_VIEW');
    const [create] = read().actions;
    expect(create).toMatchObject({ label: 'New Ticket', requires: { met: true } });
    expect(create?.iconAction).toBeUndefined();
  });
});
