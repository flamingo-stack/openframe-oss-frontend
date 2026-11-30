'use client';

import { CheckCircleIcon, TrashIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { PageActionButton } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type UseCursorPagerReturn, useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo, useState } from 'react';
import type { notificationsSectionQuery as NotificationsSectionQueryType } from '@/__generated__/notificationsSectionQuery.graphql';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import {
  type NotificationEntityScope,
  notificationsConnectionFilters,
  UNFILTERED_NOTIFICATION_PAIR,
} from '@/graphql/notifications/notifications-helpers';
import { useNotificationMutations } from '@/graphql/notifications/use-notification-mutations';
import { useNotificationsPageRefresh } from '../hooks/use-notifications-page-refresh';
import { NotificationsSection, type NotificationsScope, notificationsSectionQuery } from './notifications-section';

/**
 * The page's actions move the drawer's copy of a row too (and its sidebar bucket): the drawer's unread list is the
 * one connection left. The page itself re-reads its page once the server has the action.
 */
const DRAWER_PAIRS = [UNFILTERED_NOTIFICATION_PAIR];

export type NotificationsTabId = 'new' | 'history';

interface NotificationsTabProps {
  tab: NotificationsTabId;
  /** The URL's search: what the query reads (deferred), so a search and an old cursor never meet in one request. */
  urlSearch: string;
  /** The search box's live value and its setter (debounced into the URL by the page). */
  searchValue: string;
  onSearchChange: (value: string) => void;
  entity: NotificationEntityScope | null;
  scope?: NotificationsScope;
  /** The URL's pager, shared by both tabs: a tab switch clears it in the same URL write. */
  pager: UseCursorPagerReturn;
}

/**
 * One tab of the page: New lists the unread notifications, History the read ones, one page per request. Mounted per
 * tab (the page keys it), so a tab switch reads the new tab's first page through its loading form, and never draws
 * the other tab's rows while it waits.
 */
export function NotificationsTab({
  tab,
  urlSearch,
  searchValue,
  onSearchChange,
  entity,
  scope,
  pager,
}: NotificationsTabProps) {
  const { toast } = useToast();
  const history = tab === 'history';

  // Keyed on the scope's strings: the parsed scope is a new object every render, and the deferred read compares the
  // filter by identity.
  const entityType = entity?.type;
  const entityId = entity?.id;
  const filter = useMemo(
    () =>
      notificationsConnectionFilters(history, '', entityType && entityId ? { type: entityType, id: entityId } : null)
        .filter,
    [history, entityType, entityId],
  );
  const { deferredFilters, deferredSearch, deferredPage, isPending } = useDeferredQuery(
    filter,
    urlSearch,
    pager.variables,
  );
  const variables = { filter: deferredFilters, search: deferredSearch.trim() || null, ...deferredPage };
  const refetch = useRefetchPage<NotificationsSectionQueryType>(notificationsSectionQuery, variables);
  const refetchNow = useNotificationsPageRefresh({ refetch, showsArrivals: !history && pager.isFirstPage });

  const { markRead, markAllRead, markEntityRead, removeNotification, removeAllRead, ...pending } =
    useNotificationMutations({
      filterPairs: DRAWER_PAIRS,
      onMarkReadCompleted: refetchNow,
      onDeleteCompleted: refetchNow,
      onMarkAllReadCompleted: () => {
        toast({ title: 'All notifications marked as read', variant: 'success' });
        refetchNow();
      },
      onMarkEntityReadCompleted: () => {
        toast({ title: 'Notifications marked as read', description: scope?.label ?? '', variant: 'success' });
        refetchNow();
      },
      onDeleteAllReadCompleted: () => {
        toast({ title: 'All read notifications deleted', variant: 'success' });
        refetchNow();
      },
    });

  const [isDeleteAllConfirmOpen, setDeleteAllConfirmOpen] = useState(false);

  // The dialog closes on confirm instead of waiting for the mutation: the table is read again once the server has it,
  // and a failure surfaces through the hook's toast.
  const confirmDeleteAll = () => {
    setDeleteAllConfirmOpen(false);
    removeAllRead();
  };

  // Scoped to one entity, "all" is that entity's: the global mark-all would read every other notification too.
  const markAllAction: PageActionButton = {
    label: 'Mark All Complete',
    icon: <CheckCircleIcon className="text-ods-text-secondary" />,
    onClick: entity ? () => markEntityRead(entity) : markAllRead,
    variant: 'outline',
    disabled: entity ? pending.isMarkingEntityRead : pending.isMarkingAllRead,
  };
  const deleteAllAction: PageActionButton = {
    label: 'Delete All',
    icon: <TrashIcon className="text-ods-error" />,
    onClick: () => setDeleteAllConfirmOpen(true),
    variant: 'outline',
    disabled: pending.isDeletingAllRead,
  };
  // Delete All not while scoped to one entity: the backend deletes every read notification, and has no per-entity one.
  let actions: PageActionButton[] = [markAllAction];
  if (history) actions = entity ? [] : [deleteAllAction];

  return (
    <>
      <NotificationsSection
        title={history ? 'Notifications History' : 'New Notifications'}
        list={{ variables, pager, isPending, refetch }}
        searchValue={searchValue}
        onSearchChange={onSearchChange}
        scope={scope}
        rowVariant={history ? 'read' : 'unread'}
        onMarkRead={markRead}
        onDelete={history ? removeNotification : undefined}
        actions={actions}
      />

      {history && (
        <ConfirmDialog
          open={isDeleteAllConfirmOpen}
          onOpenChange={setDeleteAllConfirmOpen}
          title="Delete All Notifications"
          description="All notifications in history will be permanently deleted, including those hidden by the current search. This action cannot be undone."
          confirmLabel="Delete All"
          variant="destructive"
          onConfirm={confirmDeleteAll}
        />
      )}
    </>
  );
}
