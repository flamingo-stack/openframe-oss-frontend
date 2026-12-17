import type { UseQueryResult } from '@tanstack/react-query';
import type { Dialog } from '@/app/(app)/tickets/types/dialog.types';
import type { AssignedItemsPayload } from './use-assigned-items';

const noop = () => {};

/** A ticket row as `toDialog` keys it: on the raw id. */
const ticket = (rawId: string, title: string): Dialog => ({
  id: rawId,
  title,
  owner: { type: 'CLIENT' },
  createdAt: '2026-12-01T10:00:00Z',
  resolvedAt: null,
});

/** A ticket's assignment ref: the server's global id. */
export const ref = (rawId: string, label: string) => ({ id: btoa(`Ticket:${rawId}`), label });

export const FINDING_TICKET = ticket('t-1', 'Filed from the finding');
export const RULE_TICKET = ticket('t-2', 'Filed by the rule');

/**
 * The react-query result fields `withGroupTickets` reads, in the shape each state has. The section test feeds this to
 * the real `withGroupTickets`, so both tests share it: a field the merge starts reading is added here once. A test
 * that asserts on `refetch` passes its own mock.
 */
export const groupRead = (over: Record<string, unknown>) =>
  ({
    isPending: false,
    isLoading: false,
    isPaused: false,
    isError: false,
    fetchStatus: 'idle',
    data: undefined,
    error: null,
    refetch: noop,
    ...over,
  }) as unknown as UseQueryResult<AssignedItemsPayload, Error>;

/** A group read waiting for its first answer. */
export const groupLoading = () => groupRead({ isPending: true, isLoading: true, fetchStatus: 'fetching' });

/** A group read that failed. */
export const groupFailed = () => groupRead({ isError: true, error: new Error('Gateway timeout') });

/** A group read that answered with these tickets. */
export const groupAnswered = (...tickets: Dialog[]) =>
  groupRead({ data: { refs: tickets.map(t => ref(t.id, t.title)), tickets } });
