/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useCallback, useEffect, useRef } from 'react';
import { useMutation, useRelayEnvironment } from 'react-relay';
import type { deleteAllReadNotificationsMutation as DeleteAllReadNotificationsMutationType } from '@/__generated__/deleteAllReadNotificationsMutation.graphql';
import type { deleteNotificationMutation as DeleteNotificationMutationType } from '@/__generated__/deleteNotificationMutation.graphql';
import type { markAllNotificationsReadMutation as MarkAllReadMutationType } from '@/__generated__/markAllNotificationsReadMutation.graphql';
import type { markNotificationsReadForEntityMutation as MarkEntityReadMutationType } from '@/__generated__/markNotificationsReadForEntityMutation.graphql';
import { deleteAllReadNotificationsMutation } from './delete-all-read-notifications-mutation';
import { deleteNotificationMutation } from './delete-notification-mutation';
import {
  clearEntityUnreadCounts,
  entityRefsOfEntity,
  entityRefsOfNotifications,
  refreshEntityUnreadCounts,
} from './entity-unread-counts';
import { markAllNotificationsReadMutation } from './mark-all-notifications-read-mutation';
import { commitMarkNotificationRead } from './mark-notification-read-mutation';
import { markNotificationsReadForEntityMutation } from './mark-notifications-read-for-entity-mutation';
import { refetchNotificationsDrawer } from './notifications-drawer-relay';
import {
  makeDeleteNotificationUpdater,
  makeMarkAllReadUpdater,
  type NotificationConnectionPair,
  type NotificationEntityScope,
} from './notifications-helpers';
import { refreshUnreadCounts } from './unread-counts-relay';

export type NotificationMutation = 'markRead' | 'markAllRead' | 'markEntityRead' | 'delete' | 'deleteAllRead';

interface UseNotificationMutationsOptions {
  filterPairs: NotificationConnectionPair[];
  onError?: (operation: NotificationMutation, err: Error) => void;
  /** One notification the user read (not an automatic read): the server has it. */
  onMarkReadCompleted?: () => void;
  /** One notification deleted: the server has it. */
  onDeleteCompleted?: () => void;
  onMarkAllReadCompleted?: () => void;
  /** Mark All Complete on a list scoped to one entity: only that entity's notifications were read. */
  onMarkEntityReadCompleted?: () => void;
  onDeleteAllReadCompleted?: () => void;
}

export function useNotificationMutations({
  filterPairs,
  onError,
  onMarkReadCompleted,
  onDeleteCompleted,
  onMarkAllReadCompleted,
  onMarkEntityReadCompleted,
  onDeleteAllReadCompleted,
}: UseNotificationMutationsOptions) {
  const { toast } = useToast();
  const environment = useRelayEnvironment();
  const [markAllReadCommit, isMarkingAllRead] = useMutation<MarkAllReadMutationType>(markAllNotificationsReadMutation);
  const [deleteCommit] = useMutation<DeleteNotificationMutationType>(deleteNotificationMutation);
  const [deleteAllReadCommit, isDeletingAllRead] = useMutation<DeleteAllReadNotificationsMutationType>(
    deleteAllReadNotificationsMutation,
  );
  const [markEntityReadCommit, isMarkingEntityRead] = useMutation<MarkEntityReadMutationType>(
    markNotificationsReadForEntityMutation,
  );

  const filterPairsRef = useRef(filterPairs);
  // Latest-value refs, written after the commit rather than during render:
  // a render-phase ref write is what `react-hooks/refs` forbids, and every
  // reader below runs in an effect, a timer or an event handler.
  useEffect(() => {
    filterPairsRef.current = filterPairs;
  });

  const commitMarkRead = useCallback(
    (id: string, reportFailure: (err: Error) => void, onCompleted?: () => void) => {
      commitMarkNotificationRead(environment, id, {
        pairs: () => filterPairsRef.current,
        onError: err => {
          reportFailure(err);
          onError?.('markRead', err);
        },
        onCompleted,
      });
    },
    [environment, onError],
  );

  const markRead = useCallback(
    (id: string) => {
      commitMarkRead(
        id,
        err => {
          toast({ title: 'Failed to mark as read', description: err.message, variant: 'destructive' });
        },
        onMarkReadCompleted,
      );
    },
    [commitMarkRead, onMarkReadCompleted, toast],
  );

  /**
   * `markRead` for a read nobody asked for, so no toast: the user can do nothing about it, the row
   * just stays unread, and a route matching many rows would stack one toast per row.
   */
  const autoMarkRead = useCallback(
    (id: string) => {
      commitMarkRead(id, err => {
        console.warn('[Notifications] auto mark-read failed:', id, err);
      });
    },
    [commitMarkRead],
  );

  const markAllRead = useCallback(() => {
    const updater = (store: Parameters<ReturnType<typeof makeMarkAllReadUpdater>>[0]) =>
      makeMarkAllReadUpdater(filterPairsRef.current)(store);
    markAllReadCommit({
      variables: {},
      optimisticUpdater: updater,
      updater,
      onCompleted: () => {
        refreshUnreadCounts(environment);
        clearEntityUnreadCounts(environment);
        onMarkAllReadCompleted?.();
      },
      onError: err => {
        toast({ title: 'Failed to mark all as read', description: err.message, variant: 'destructive' });
        onError?.('markAllRead', err);
      },
    });
  }, [environment, markAllReadCommit, onError, onMarkAllReadCompleted, toast]);

  /**
   * Mark All Complete where the list is one entity's: only that entity's notifications, loaded or not. No list holds
   * one entity's notifications as a connection (the `/notifications` page reads one page per request), so nothing is
   * edited in place: once the server has it, the counts and the drawer's first page are read again (the drawer may
   * list some of them), and the caller re-reads its page.
   */
  const markEntityRead = useCallback(
    (entity: NotificationEntityScope) => {
      markEntityReadCommit({
        variables: { entityType: entity.type, entityId: entity.id },
        onCompleted: () => {
          refreshUnreadCounts(environment);
          refreshEntityUnreadCounts(environment, entityRefsOfEntity(entity.type, entity.id));
          refetchNotificationsDrawer(environment);
          onMarkEntityReadCompleted?.();
        },
        onError: err => {
          toast({ title: 'Failed to mark notifications as read', description: err.message, variant: 'destructive' });
          onError?.('markEntityRead', err);
        },
      });
    },
    [environment, markEntityReadCommit, onError, onMarkEntityReadCompleted, toast],
  );

  const removeNotification = useCallback(
    (id: string) => {
      const updater = (store: Parameters<ReturnType<typeof makeDeleteNotificationUpdater>>[0]) =>
        makeDeleteNotificationUpdater(id, filterPairsRef.current)(store);
      const entityRefs = entityRefsOfNotifications(environment, [id]);
      deleteCommit({
        variables: { id },
        optimisticUpdater: updater,
        updater,
        onCompleted: () => {
          // Deleting an unread notification changes per-category counts, and its entity's.
          refreshUnreadCounts(environment);
          refreshEntityUnreadCounts(environment, entityRefs);
          onDeleteCompleted?.();
        },
        onError: err => {
          toast({ title: 'Failed to delete notification', description: err.message, variant: 'destructive' });
          onError?.('delete', err);
        },
      });
    },
    [deleteCommit, environment, onDeleteCompleted, onError, toast],
  );

  /** Delete every read notification. Only the history lists them, and it re-reads its page once the server has it. */
  const removeAllRead = useCallback(() => {
    deleteAllReadCommit({
      variables: {},
      onCompleted: () => {
        onDeleteAllReadCompleted?.();
      },
      onError: err => {
        toast({ title: 'Failed to delete read notifications', description: err.message, variant: 'destructive' });
        onError?.('deleteAllRead', err);
      },
    });
  }, [deleteAllReadCommit, onError, onDeleteAllReadCompleted, toast]);

  return {
    markRead,
    autoMarkRead,
    markAllRead,
    markEntityRead,
    removeNotification,
    removeAllRead,
    isMarkingAllRead,
    isMarkingEntityRead,
    isDeletingAllRead,
  };
}
