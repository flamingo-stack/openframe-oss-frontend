/**
 * The header time tracker (RBAC, CU-17tkuw6b73x): logging one's own time needs Time entries Manage. The lib's panel has
 * no place for a reason, so without it the host hands the panel its writes disabled (start, pause and resume, finish,
 * manual entry, editing a recent entry); with it, the panel is as before. Without Time entries View the whole tracker is
 * off: no timer, no recent entries and no pickers are read.
 */
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { TimeTrackerHostProvider } from './time-tracker-host-provider';

const tracker = vi.hoisted(() => ({
  view: 'allowed',
  asked: [] as string[],
  options: null as { enabled: boolean } | null,
  own: undefined as { met: boolean; reason: string } | undefined,
  props: null as Record<string, unknown> | null,
}));

vi.mock('@flamingo-stack/openframe-frontend-core/components/features', () => ({
  TimeTrackerProvider: ({ children, ...props }: { children: ReactNode }) => {
    tracker.props = props;
    return children;
  },
}));
vi.mock('@/app/components/shared/work-time-table/use-time-entry-requirements', () => ({
  useTimeEntryRequirements: () => ({ own: tracker.own, entryOf: () => undefined }),
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionGate: (permission: string) => {
    tracker.asked.push(permission);
    return tracker.view;
  },
}));
// The mutations are never sent here; their `graphql` tags need the Relay transform vitest has not.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useMutation: () => [vi.fn(), false],
  useLazyLoadQuery: vi.fn(),
  usePaginationFragment: vi.fn(),
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/dashboard', useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock('@/stores', () => ({ useAuthStore: (select: (state: unknown) => unknown) => select({ user: { id: 'u1' } }) }));
vi.mock('@/app/components/shared/hydrator-boundary', () => ({ HydratorBoundary: () => <i data-reads="" /> }));
vi.mock('@/app/components/manual-entry-modal', () => ({ ManualEntryModal: () => null }));
vi.mock('@/app/components/shared/confirm-dialog', () => ({ ConfirmDialog: () => null }));
vi.mock('@/app/components/use-ticket-customer-selection', () => ({
  useTicketCustomerSelection: (options: { enabled: boolean }) => {
    tracker.options = options;
    return {
      ticketId: null,
      customerId: null,
      customerLocked: false,
      ticketOptions: [],
      customerOptions: [],
      ticketsLoading: false,
      customersLoading: false,
      setTicketSearch: vi.fn(),
      setCustomerSearch: vi.fn(),
      selectTicket: vi.fn(),
      selectCustomer: vi.fn(),
      reset: vi.fn(),
    };
  },
}));

afterEach(() => {
  unmountAll();
  tracker.props = null;
  tracker.view = 'allowed';
  tracker.asked = [];
  tracker.options = null;
});

function panel(own: typeof tracker.own) {
  tracker.own = own;
  mount(
    <TimeTrackerHostProvider enabled>
      <p>app</p>
    </TimeTrackerHostProvider>,
  );
  if (!tracker.props) throw new Error('no tracker');
  return tracker.props;
}

describe('TimeTrackerHostProvider', () => {
  it('without Time entries Manage: hands the panel its writes disabled', () => {
    const props = panel({ met: false, reason: 'Needs Manage on Time entries' });
    expect(props.isStarting).toBe(true);
    expect(props.isSubmitting).toBe(true);
    expect(props.onManualEntry).toBeUndefined();
    expect(props.onEntryClick).toBeUndefined();
    // Reading one's own time stays open.
    expect(props.onOpenMyTime).toBeTypeOf('function');
  });

  it('with it, or for the Owner and Admins: the panel as before', () => {
    for (const own of [{ met: true, reason: 'Needs Manage on Time entries' }, undefined]) {
      const props = panel(own);
      expect(props.isStarting).toBe(false);
      expect(props.isSubmitting).toBe(false);
      expect(props.onManualEntry).toBeTypeOf('function');
      expect(props.onEntryClick).toBeTypeOf('function');
      unmountAll();
    }
  });

  it.each([
    ['allowed', true, true],
    ['loading', true, false],
    ['denied', true, false],
    ['allowed', false, false],
  ])('Time entries View %s, host enabled %s: the tracker reads %s', (view, enabled, reads) => {
    tracker.view = view;
    const { container } = mount(
      <TimeTrackerHostProvider enabled={enabled}>
        <p>app</p>
      </TimeTrackerHostProvider>,
    );
    expect(tracker.asked).toContain('TIME_ENTRIES_VIEW');
    expect(tracker.props?.enabled).toBe(reads);
    expect(tracker.options).toEqual({ enabled: reads });
    expect(container.querySelectorAll('[data-reads]')).toHaveLength(reads ? 2 : 0);
    // The app under it stays whatever the answer.
    expect(container.textContent).toBe('app');
  });
});
