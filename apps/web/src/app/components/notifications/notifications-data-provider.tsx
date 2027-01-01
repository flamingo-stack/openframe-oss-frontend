/* oxlint-disable max-lines -- Over 300 lines since before the limit (2026-11-23). Split it by responsibility when you
 * work on it, and never let it grow. */
'use client';

import {
  ApprovalRequestNotificationTile,
  getApprovalMeta,
  isApprovalNotification,
  type Notification,
  NotificationPopups,
  type NotificationsActions,
  NotificationsProvider,
  NotificationTile,
  type RenderNotificationTile,
  useNotifications,
} from '@flamingo-stack/openframe-frontend-core';
import type { ChatApprovalOptions } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useLocalStorage } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useNatsJsonSubscription, useOptionalNats } from '@flamingo-stack/openframe-frontend-core/nats';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  ConnectionHandler,
  commitLocalUpdate,
  commitMutation,
  useLazyLoadQuery,
  usePaginationFragment,
  useRelayEnvironment,
} from 'react-relay';
import type { IEnvironment, RecordProxy, RecordSourceSelectorProxy } from 'relay-runtime';
import type { cancelPendingPushMutation as CancelPendingPushMutationType } from '@/__generated__/cancelPendingPushMutation.graphql';
import type { markNotificationReadMutation as MarkReadMutationType } from '@/__generated__/markNotificationReadMutation.graphql';
import type { notificationsDrawerRelay_query$key as NotificationsDrawerFragmentKey } from '@/__generated__/notificationsDrawerRelay_query.graphql';
import type { notificationsDrawerRelayPaginationQuery as NotificationsDrawerPaginationQueryType } from '@/__generated__/notificationsDrawerRelayPaginationQuery.graphql';
import type { notificationsDrawerRelayQuery as NotificationsDrawerRelayQueryType } from '@/__generated__/notificationsDrawerRelayQuery.graphql';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { ContentErrorBoundary, drawNothing, useRetryKey } from '@/app/components/shared/content-error-boundary';
import { HydratorBoundary } from '@/app/components/shared/hydrator-boundary';
import { useMingoHidden } from '@/app/hooks/use-mingo-access';
import { NotificationReadStatus, type NotificationSeverity } from '@/generated/schema-enums';
import { cancelPendingPushMutation } from '@/graphql/notifications/cancel-pending-push-mutation';
import {
  entityRefsOfAttributes,
  entityRefsOfNotifications,
  refreshEntityUnreadCounts,
} from '@/graphql/notifications/entity-unread-counts';
import { getLiveConnectionPairs, signalNotificationsPage } from '@/graphql/notifications/live-connection-pairs';
import { markNotificationReadMutation } from '@/graphql/notifications/mark-notification-read-mutation';
import {
  DRAWER_PAGE_SIZE,
  notificationsDrawerRelayFragment,
  notificationsDrawerRelayQuery,
  refetchNotificationsDrawer,
} from '@/graphql/notifications/notifications-drawer-relay';
import {
  adjustUnreadCount,
  connectionHasNode,
  isApprovalResolved,
  isReadStateEvent,
  makeMarkReadUpdater,
  makeReadStateUpdater,
  mapNotificationNode,
  NOTIFICATION_ATTR,
  type NotificationReadStateEvent,
  isReadStatus,
  isUnreadRecord,
  NOTIFICATIONS_CONNECTION_KEY,
  parseCreatedAt,
  parseSeverity,
  readNotificationAttributes,
  readNotificationNode,
  setReadStatus,
  stripNotificationMarkup,
  UNFILTERED_NOTIFICATION_PAIR,
} from '@/graphql/notifications/notifications-helpers';
import { refreshUnreadCounts } from '@/graphql/notifications/unread-counts-relay';
import { useNotificationMutations } from '@/graphql/notifications/use-notification-mutations';
import {
  getActiveDialogViews,
  getServerActiveDialogViews,
  isDialogViewActive,
  subscribeActiveDialogViews,
} from '@/lib/active-dialog-views';
import { isSaasTenantMode } from '@/lib/app-mode';
import { notificationGlobalId } from '@/lib/relay-id';
import { routes } from '@/lib/routes';
import { ATTENTION_IDLE_MS, isSessionActive, PRESENCE_IDLE_MS, subscribeAttention } from '@/lib/session-activity';
import { withNotificationIcon } from './notification-category-icons';
import {
  ADMIN_AI_MESSAGE_TYPE,
  ADMIN_AI_TICKET_MESSAGE_TYPE,
  followNotificationTap,
  natsNotificationRawId,
  type NotificationAction,
  notificationTargetsDialog,
  notificationTargetsLocation,
  resolveNotificationAction,
} from './notification-navigation';
import { canOpenMingoDialogOverPage, openMingoDialog } from './open-mingo-dialog';
import { useApproveRequest } from './use-approve-request';

const SHOW_POPUPS_STORAGE_KEY = 'of.notifications:showPopups';
const SHOW_DESKTOP_POPUPS_STORAGE_KEY = 'of.notifications:desktop';
const DESKTOP_NOTIFICATION_ICON = '/assets/openframe/android-chrome-192x192.png';
const NOTIFICATION_SUBJECT_PREFIX = 'user';
const NOTIFICATION_SUBJECT_SUFFIX = 'notification';
const POPUP_OFFSET_CLASS = 'top-16 md:top-[4.5rem]';
const NOTIFICATIONS_HISTORY_HREF = routes.notifications({ tab: 'history' });

const DRAWER_FILTER_PAIRS = [UNFILTERED_NOTIFICATION_PAIR];
const MINGO_REPLY_TYPES = new Set<string>([ADMIN_AI_MESSAGE_TYPE, ADMIN_AI_TICKET_MESSAGE_TYPE]);
/** Write a JSON custom-scalar field: RecordProxy.setValue rejects objects, so use the normalizer's unsafe setter. */
function setJsonScalar(record: unknown, name: string, value: Record<string, unknown> | null) {
  (record as Record<string, (v: unknown, n: string) => void>).setValue__UNSAFE(value, name);
}

/** The payload's flat attribute map, or an empty one for a push that carries none. */
function payloadAttributes(payload: NatsNotificationPayload): Record<string, string> {
  return readNotificationAttributes(payload.attributes);
}

function payloadDialogId(payload: NatsNotificationPayload): string | null {
  return payloadAttributes(payload)[NOTIFICATION_ATTR.dialogId] ?? null;
}

/**
 * Write the notification's `type` + `attributes` onto the store record.
 *
 * Every field the row fragment selects has to end up present, even as null — a field left
 * unwritten reads back as missing data, which makes Relay refetch the row (or blank it),
 * and a live push must not depend on the network to render. So each is either written from
 * the push, kept from what the record already had, or explicitly nulled.
 *
 * Attributes MERGE rather than replace: an UPDATED push is expected to carry the full map,
 * but a partial one (say a resolve sending only the resolution keys) should top the record
 * up instead of blanking the ids the tile navigates by.
 *
 * Nothing else on the payload is written. In particular the retired typed `context` is not
 * selected by the fragment, so it is neither rebuilt nor nulled here — writing a `null`
 * LINK for it is what Relay's `setLinkedRecord` throws on, and a throwing updater stays in
 * the queue and fails every later store commit until a reload.
 */
function writeNotificationShapes(node: RecordProxy, payload: NatsNotificationPayload): void {
  if (payload.type) node.setValue(payload.type, 'type');
  else if (node.getValue('type') === undefined) node.setValue(null, 'type');

  if (payload.attributes) {
    const merged = {
      ...readNotificationAttributes(node.getValue('attributes')),
      ...readNotificationAttributes(payload.attributes),
    };
    setJsonScalar(node, 'attributes', merged);
  } else if (node.getValue('attributes') === undefined) {
    setJsonScalar(node, 'attributes', null);
  }
}

/**
 * Prepend a notification node to the unread connection. Returns whether an edge
 * was actually inserted, so the caller bumps the unread count only for genuinely
 * new rows and a redelivered push cannot double-count.
 */
function prependNotificationEdge(
  store: RecordSourceSelectorProxy,
  conn: RecordProxy,
  node: RecordProxy,
  relayId: string,
): boolean {
  if (connectionHasNode(conn, relayId)) return false;
  const edge = ConnectionHandler.createEdge(store, conn, node, 'NotificationEdge');
  ConnectionHandler.insertEdgeBefore(conn, edge);
  return true;
}

/**
 * READ / ARCHIVED / DELETED: the recipient's read-state changed in another tab, on another
 * device, in this tab (its own mutation echoes back — the updaters are idempotent for that),
 * or because the notification's ticket or dialog was archived. Ids only, so nothing is
 * rendered from the event: the cards already in the drawer are flipped or dropped in place.
 *
 * An id the store never loaded (a card outside the paged window, a bulk mark-all) adjusts
 * no bucket locally, so the counts are refetched after every event either way.
 *
 * The `/notifications` page holds no connection: it is told, and re-reads the page on screen.
 */
function applyReadStateEvent(
  environment: IEnvironment,
  eventType: NotificationReadStateEvent,
  notificationIds: readonly string[] | undefined,
): void {
  const ids = (notificationIds ?? []).filter(id => typeof id === 'string' && id.length > 0).map(notificationGlobalId);
  if (ids.length === 0) return;
  commitLocalUpdate(environment, makeReadStateUpdater(eventType, ids, getLiveConnectionPairs()));
  refreshUnreadCounts(environment);
  refreshEntityUnreadCounts(environment, entityRefsOfNotifications(environment, ids));
  signalNotificationsPage('changed');
}

interface NatsNotificationPayload {
  id?: string;
  notificationId?: string;
  severity?: NotificationSeverity | Lowercase<NotificationSeverity>;
  title?: string;
  description?: string;
  createdAt?: string | number;
  // Backend NotificationCategory (e.g. MINGO); buckets the sidebar unread count.
  category?: string;
  // CREATED is the initial push; UPDATED supersedes an earlier push with the same id
  // (e.g. an approval request whose status changed). Absent → treat as CREATED.
  // Read-state events (`NotificationReadStateEvent`) carry no card and no top-level id — only
  // `notificationIds` — and say the recipient's read-state changed elsewhere.
  eventType?: 'CREATED' | 'UPDATED' | NotificationReadStateEvent;
  // Read-state events only: every notification the transition touched. A bulk action
  // (mark all read, delete all read) arrives as ONE event carrying every id.
  notificationIds?: string[];
  // The notification's facts: the backend type string and the flat attribute map (entity
  // ids at fixed keys, approval fields, whatever else the catalog declares for the type).
  type?: string;
  attributes?: Record<string, unknown>;
}

interface PaginationState {
  hasMore: boolean;
  isLoadingMore: boolean;
  loadMore?: () => void;
}

const EMPTY_PAGINATION: PaginationState = { hasMore: false, isLoadingMore: false };

interface TileHelpers {
  onComplete: (id: string) => void;
  onSettle: (id: string) => void;
  liveDurationMs?: number;
}

interface NavigationTileWrapperProps {
  notification: Notification;
  helpers: TileHelpers;
  children: ReactNode;
}

/**
 * Open what a notification points at, from either imperative surface — a clicked tile or
 * a desktop OS banner. A Mingo chat opens over the page when the composer dock can (the
 * sheet, as the classic drawer did): no URL changes then, so the location-based
 * `EntityViewAutoReader` never sees the user arrive and the notification is marked read
 * here. Anything else is followed as a shell's tap is (`followNotificationTap`): an
 * announcement's link opens and is read on the spot, any other route is read where it lands.
 */
function openNotificationTarget(
  action: NotificationAction,
  notificationId: string,
  { markRead, navigate }: { markRead: (id: string) => void; navigate: (route: string) => void },
): void {
  if (action.mingoDialogId && canOpenMingoDialogOverPage()) {
    openMingoDialog(action.mingoDialogId);
    markRead(notificationId);
    return;
  }
  followNotificationTap(action, { navigate, markRead: () => markRead(notificationId) });
}

/** Wraps a tile so its body navigates to the notification's target entity; inner buttons keep their own clicks. */
function NavigationTileWrapper({ notification, helpers, children }: NavigationTileWrapperProps) {
  const router = useRouter();
  const { close, markRead } = useNotifications();
  const action = resolveNotificationAction(notification);

  const navigate = useCallback(
    (event: ReactMouseEvent<HTMLDivElement> | ReactKeyboardEvent<HTMLDivElement>) => {
      // Inner controls (Approve/Reject, expand toggle, dismiss) own their own clicks.
      if ((event.target as HTMLElement).closest('button')) return;
      if (!action) return;
      if ('key' in event) {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
      }
      close();
      // Settle (dismiss the live tile) but keep it unread until the user acts on the entity.
      helpers.onSettle(notification.id);
      openNotificationTarget(action, notification.id, { markRead, navigate: router.push });
    },
    [action, close, helpers, notification, router, markRead],
  );

  if (!action) return <>{children}</>;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={navigate}
      onKeyDown={navigate}
      className="cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ods-accent"
    >
      {children}
    </div>
  );
}

interface ApprovalTileWithNavigationProps {
  notification: Notification;
  helpers: TileHelpers;
  onDecide: (approvalRequestId: string, approve: boolean, options?: ChatApprovalOptions) => Promise<void>;
}

function ApprovalTileWithNavigation({ notification, helpers, onDecide }: ApprovalTileWithNavigationProps) {
  return (
    <NavigationTileWrapper notification={notification} helpers={helpers}>
      <ApprovalRequestNotificationTile
        notification={notification}
        onApprove={(approvalRequestId, options) => onDecide(approvalRequestId, true, options)}
        onReject={approvalRequestId => onDecide(approvalRequestId, false)}
        onComplete={helpers.onComplete}
        onSettle={helpers.onSettle}
        liveDurationMs={helpers.liveDurationMs}
      />
    </NavigationTileWrapper>
  );
}

export function NotificationsDataProvider({ children }: { children: ReactNode }) {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);
  const userId = useAuthStore(s => s.user?.id);
  const [showPopups, setShowPopups] = useLocalStorage<boolean>(SHOW_POPUPS_STORAGE_KEY, true);
  const [showDesktopPopups, setShowDesktopPopups] = useLocalStorage<boolean>(SHOW_DESKTOP_POPUPS_STORAGE_KEY, false);

  return (
    <NotificationsDataInner
      userId={isAuthenticated ? (userId ?? null) : null}
      showPopups={showPopups}
      onShowPopupsChange={setShowPopups}
      showDesktopPopups={showDesktopPopups}
      onShowDesktopPopupsChange={setShowDesktopPopups}
    >
      {children}
    </NotificationsDataInner>
  );
}

interface NotificationsDataInnerProps {
  userId: string | null;
  showPopups: boolean;
  onShowPopupsChange: (value: boolean) => void;
  showDesktopPopups: boolean;
  onShowDesktopPopupsChange: (value: boolean) => void;
  children: ReactNode;
}

function NotificationsDataInner({
  userId,
  showPopups,
  onShowPopupsChange,
  showDesktopPopups,
  onShowDesktopPopupsChange,
  children,
}: NotificationsDataInnerProps) {
  const router = useRouter();
  const [pagination, setPagination] = useState<PaginationState>(EMPTY_PAGINATION);
  const enabled = userId !== null;

  const { markRead, autoMarkRead, markAllRead, removeNotification } = useNotificationMutations({
    filterPairs: DRAWER_FILTER_PAIRS,
  });

  const actions = useMemo<NotificationsActions>(
    () => ({
      onMarkRead: markRead,
      onMarkAllRead: markAllRead,
      onRemove: removeNotification,
    }),
    [markRead, markAllRead, removeNotification],
  );

  const handleHistoryClick = useCallback(() => {
    router.push(NOTIFICATIONS_HISTORY_HREF);
  }, [router]);

  const approveRequest = useApproveRequest({ fromTile: true });
  const noMingo = useMingoHidden();

  const decideApproval = useCallback(
    async (approvalRequestId: string, approve: boolean, options?: ChatApprovalOptions) => {
      if (!(await approveRequest(approvalRequestId, approve, options))) throw new Error('approval request failed');
    },
    [approveRequest],
  );

  const renderTile = useCallback<RenderNotificationTile>(
    (notification, helpers) => {
      // An approval request sent before this person's role lost Mingo: a plain tile, as they may not decide it.
      if (!noMingo && isApprovalNotification(notification) && getApprovalMeta(notification)) {
        return <ApprovalTileWithNavigation notification={notification} helpers={helpers} onDecide={decideApproval} />;
      }
      // Any other tile gets the default look, made clickable only when they resolve to an action.
      if (resolveNotificationAction(notification)) {
        return (
          <NavigationTileWrapper notification={notification} helpers={helpers}>
            <NotificationTile
              notification={notification}
              liveDurationMs={helpers.liveDurationMs}
              onComplete={helpers.onComplete}
              onSettle={helpers.onSettle}
            />
          </NavigationTileWrapper>
        );
      }
      return undefined;
    },
    [decideApproval, noMingo],
  );

  return (
    <NotificationsProvider
      actions={enabled ? actions : undefined}
      onHistoryClick={enabled ? handleHistoryClick : undefined}
      historyHref={enabled ? NOTIFICATIONS_HISTORY_HREF : undefined}
      defaultShowPopups={showPopups}
      onShowPopupsChange={onShowPopupsChange}
      defaultShowDesktopPopups={showDesktopPopups}
      onShowDesktopPopupsChange={onShowDesktopPopupsChange}
      maxNotifications={Number.POSITIVE_INFINITY}
      hasMore={enabled ? pagination.hasMore : false}
      isLoadingMore={enabled ? pagination.isLoadingMore : false}
      onLoadMore={enabled ? pagination.loadMore : undefined}
      renderTile={enabled ? renderTile : undefined}
    >
      {enabled && (
        <>
          <ContentErrorBoundary label="NotificationsDrawer" fallback={drawNothing}>
            <HydratorBoundary>
              <NotificationsDrawerHydrator onPaginationChange={setPagination} />
            </HydratorBoundary>
          </ContentErrorBoundary>
          <NotificationsLiveBridge userId={userId} />
          <EntityViewAutoReader autoMarkRead={autoMarkRead} />
          <NotificationPopups className={POPUP_OFFSET_CLASS} />
        </>
      )}
      {children}
    </NotificationsProvider>
  );
}

/**
 * Marks an unread notification read once the user opens the entity it points at (the mingo
 * dialog, the ticket, …). Works off the shared route mapping so it stays consistent across
 * every entity type a notification can carry. The read's updater moves the row in the store,
 * and the drawer list, the unread connection and the sidebar bucket all follow from that. A
 * chat in the sheet over a page changes no URL, so the notification's own target route never
 * matches it, and "viewing" is the union of the location match and the active-dialog-views
 * registry.
 *
 * Takes `autoMarkRead` rather than the context's `markRead`, which is the user's and toasts.
 */
function EntityViewAutoReader({ autoMarkRead }: { autoMarkRead: (id: string) => void }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const activeDialogs = useSyncExternalStore(
    subscribeActiveDialogViews,
    getActiveDialogViews,
    getServerActiveDialogViews,
  );
  const { notifications } = useNotifications();
  // The gate below is time-varying, but none of the effect's other deps change when
  // the session becomes active again — so without this a notification that arrived
  // while the user was idle on its entity would stay unread until some unrelated dep
  // happened to re-run the effect. Hard edges (focus / foreground) plus the first
  // input after the attention window lapsed: a technician who sat reading a ticket
  // chat through a client message and then moved is back, and that message is the
  // one on screen — without the input edge it stayed unread until the board's next
  // poll badged the very ticket they had just left. A few re-renders per session on
  // a component that renders null.
  const [activityEdge, setActivityEdge] = useState(0);
  useEffect(() => subscribeAttention(() => setActivityEdge(edge => edge + 1)), []);

  // Rows already tried since the user last did something. A failed read reverts its optimistic
  // update, which lists the row again and re-runs the effect below with the gate still open, and
  // every new input keeps that gate open: 40 attempts in 4.4 s when measured. So only what the
  // user does earns a retry, and `notifications`, the one dep a failure moves, is left out here.
  // Runs before the effect below, so a trigger's own run already sees the set cleared.
  const attemptedRef = useRef(new Set<string>());
  useEffect(() => {
    attemptedRef.current.clear();
  }, [pathname, search, activeDialogs, activityEdge]);

  // activityEdge is the re-run trigger, not read in the body.
  useEffect(() => {
    // Called live rather than snapshotted into state: the idle timer lapsing fires no
    // event, so a captured boolean would go stale and re-open the very hole this closes.
    //
    // Same cross-device consequence as the arrival-time path, so the attention window, with
    // no exception for Mingo replies: this runs over every loaded row, not one arrival. It
    // stops a tab left sitting on an entity from reading — and retracting from the phone —
    // notifications that arrive later.
    //
    // It does NOT help at the moment of navigation: navigating is itself input, so the
    // gate passes by construction, and this effect then reads EVERY loaded unread
    // notification matching the route, including ones weeks old that the user never
    // saw. Fixing that needs an item-level signal (viewport + dwell), not this one.
    if (!isSessionActive({ idleAfterMs: ATTENTION_IDLE_MS })) return;
    const params = new URLSearchParams(search);
    for (const notification of notifications) {
      if (notification.read || attemptedRef.current.has(notification.id)) continue;
      if (
        notificationTargetsLocation(notification, pathname, params) ||
        notificationTargetsDialog(notification, activeDialogs)
      ) {
        attemptedRef.current.add(notification.id);
        autoMarkRead(notification.id);
      }
    }
  }, [pathname, search, activeDialogs, notifications, autoMarkRead, activityEdge]);

  return null;
}

interface NotificationsDrawerHydratorProps {
  onPaginationChange: (next: PaginationState) => void;
}

function NotificationsDrawerHydrator({ onPaginationChange }: NotificationsDrawerHydratorProps) {
  const { setNotifications } = useNotifications();
  const retryKey = useRetryKey();

  const queryData = useLazyLoadQuery<NotificationsDrawerRelayQueryType>(
    notificationsDrawerRelayQuery,
    { first: DRAWER_PAGE_SIZE, after: null },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  const { data, loadNext, hasNext, isLoadingNext } = usePaginationFragment<
    NotificationsDrawerPaginationQueryType,
    NotificationsDrawerFragmentKey
  >(notificationsDrawerRelayFragment, queryData);

  const notifications = useMemo(
    () =>
      data.notifications.edges.map(edge => withNotificationIcon(mapNotificationNode(readNotificationNode(edge.node)))),
    [data.notifications.edges],
  );

  useEffect(() => {
    setNotifications(notifications);
  }, [notifications, setNotifications]);

  const loadMore = useCallback(() => {
    if (!hasNext || isLoadingNext) return;
    loadNext(DRAWER_PAGE_SIZE);
  }, [hasNext, isLoadingNext, loadNext]);

  useEffect(() => {
    onPaginationChange({ hasMore: hasNext, isLoadingMore: isLoadingNext, loadMore });
  }, [hasNext, isLoadingNext, loadMore, onPaginationChange]);

  return null;
}

interface NotificationsLiveBridgeProps {
  userId: string;
}

/**
 * True when the notification points at a dialog the user is watching live (the Mingo chat
 * page, the sheet over a page, or a ticket's client chat) in a visible tab — any notification
 * carrying a `dialogId`. Such notifications are redundant — the message or approval card is
 * already rendering in the chat — so the popup is skipped and the notification
 * auto-marked read. Requires an attended session, how recently depending on the type
 * (below), not merely a visible tab.
 */
function isWatchingNotificationDialog(payload: NatsNotificationPayload): boolean {
  const dialogId = payloadDialogId(payload);
  if (!dialogId || !isDialogViewActive(dialogId)) return false;
  // Activity, not `visibilityState`. This branch marks the notification read, and
  // read state is CROSS-DEVICE — it drives PushRetractionListener, which pulls the
  // banner off the user's phone. A visible tab on an unattended desk satisfied the
  // old gate, so a laptop left open silently cleared notifications nobody saw.
  //
  // A Mingo reply is measured against presence instead. The user asked for it and is
  // waiting on it, which produces no input (the thread scrolls itself), and it lands when
  // the run ends, usually past the attention window: a popup and a phone push for the
  // reply they were reading. Presence is also where the server stops holding the push for
  // its grace, so past it the reply alerts like anything else. The cost: input recency
  // cannot tell a reader from someone who sent a prompt and walked off with the window
  // focused, and that person's phone stays silent. Nobody is waiting on an approval or a
  // client chat message, and missing one costs more, so they keep the tight window.
  const idleAfterMs = payload.type && MINGO_REPLY_TYPES.has(payload.type) ? PRESENCE_IDLE_MS : ATTENTION_IDLE_MS;
  return isSessionActive({ idleAfterMs });
}

/**
 * Mirror a live notification to the OS when the user opted in, permission is
 * granted, and the tab is hidden (visible tabs already show the in-app tile).
 * `tag` dedupes re-deliveries; clicking focuses the tab and opens the
 * notification's entity when it has one (`openNotificationTarget`).
 */
function maybeShowDesktopNotification(
  payload: NatsNotificationPayload,
  relayId: string,
  title: string,
  description: string | null,
  openTarget: (action: NotificationAction) => void,
): void {
  // Deliberately still `visibilityState`, not `isSessionActive`: this decides whether
  // to MIRROR a notification to the OS, which is reversible and costs nothing when
  // wrong — unlike auto-read and push-cancel, which are irreversible and therefore
  // demand the stricter attention test. The gap is real and known: a visible but
  // unfocused window gets no desktop banner AND no push cancel, so the phone buzzes
  // for something sitting on a second monitor. Unifying the two is a product call.
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    Notification.permission !== 'granted' ||
    document.visibilityState !== 'hidden'
  ) {
    return;
  }

  const action = resolveNotificationAction({
    id: relayId,
    title,
    createdAt: Date.now(),
    category: payload.category,
    // Every attribute, as `mapNotificationNode` does — the route mapping picks the ids it
    // knows, and a hand-picked subset here silently drops any entity added later.
    meta: { ...payloadAttributes(payload), notificationType: payload.type },
  });

  try {
    const notification = new Notification(title, {
      body: description ?? undefined,
      tag: relayId,
      icon: DESKTOP_NOTIFICATION_ICON,
    });
    notification.onclick = () => {
      window.focus();
      if (action) openTarget(action);
      notification.close();
    };
  } catch {
    // Page-context Notification construction throws on Android Chrome (service-worker only there).
  }
}

function NotificationsLiveBridge({ userId }: NotificationsLiveBridgeProps) {
  const environment = useRelayEnvironment();
  const router = useRouter();
  const { showDesktopPopups, markRead } = useNotifications();
  const subject = `${NOTIFICATION_SUBJECT_PREFIX}.${userId}.${NOTIFICATION_SUBJECT_SUFFIX}`;
  const environmentRef = useRef(environment);
  // Latest-value refs, written after the commit rather than during render:
  // a render-phase ref write is what `react-hooks/refs` forbids, and every
  // reader below runs in an effect, a timer or an event handler.
  useEffect(() => {
    environmentRef.current = environment;
  });
  // Refs keep the NATS subscription callback dependency-free (no resubscribe on toggle/navigation).
  const showDesktopPopupsRef = useRef(showDesktopPopups);
  const routerRef = useRef(router);
  const markReadRef = useRef(markRead);
  // Latest-value refs, written after the commit rather than during render:
  // a render-phase ref write is what `react-hooks/refs` forbids, and every
  // reader below runs in an effect, a timer or an event handler.
  useEffect(() => {
    showDesktopPopupsRef.current = showDesktopPopups;
    routerRef.current = router;
    markReadRef.current = markRead;
  });

  // Plain core NATS has no replay: anything published while the socket was down
  // never reaches this tab. On reconnect, re-pull the first page and the counts.
  // This IS the recovery mechanism, by decision: the DB is the source of truth
  // and NATS is a lossy live hint — no JetStream replay for notifications.
  const reconnectionCount = useOptionalNats()?.reconnectionCount ?? 0;
  const lastReconnectRef = useRef(reconnectionCount);
  useEffect(() => {
    if (reconnectionCount === lastReconnectRef.current) return;
    lastReconnectRef.current = reconnectionCount;
    refetchNotificationsDrawer(environmentRef.current);
    refreshUnreadCounts(environmentRef.current);
    signalNotificationsPage('changed');
  }, [reconnectionCount]);

  useNatsJsonSubscription<NatsNotificationPayload>(
    subject,
    useCallback(payload => {
      if (isReadStateEvent(payload.eventType)) {
        applyReadStateEvent(environmentRef.current, payload.eventType, payload.notificationIds);
        return;
      }
      const rawId = natsNotificationRawId(payload);
      if (!rawId) return;
      const relayId = notificationGlobalId(rawId);
      const severity = parseSeverity(payload.severity);
      const title = (payload.title ? stripNotificationMarkup(payload.title) : '') || 'Notification';
      const description = payload.description != null ? stripNotificationMarkup(payload.description) : null;
      // Prefer the server timestamp so the live tile matches what a later query returns;
      // local time is only the fallback for payloads that omit it.
      const createdAtSeconds = (payload.createdAt != null ? parseCreatedAt(payload.createdAt) : Date.now()) / 1000;
      const category = payload.category ?? null;
      const isUpdate = payload.eventType === 'UPDATED';
      const suppress = isWatchingNotificationDialog(payload);
      const resolution = payloadAttributes(payload)[NOTIFICATION_ATTR.resolution] ?? null;
      // The sidebar's counts and the count on the row of the device or incident the push is about move together.
      const entityRefs = entityRefsOfAttributes([payload.attributes]);
      const refreshCounts = () => {
        refreshUnreadCounts(environmentRef.current);
        refreshEntityUnreadCounts(environmentRef.current, entityRefs);
      };

      let resolutionAutoRead = false;
      let redeliveredAsRead = false;
      let connectionMissing = false;
      commitLocalUpdate(environmentRef.current, store => {
        const existing = store.get(relayId);
        // An UPDATED event mutates a notification in place (e.g. an approval that was
        // resolved). If it isn't in the store there's nothing visible to update — don't
        // resurrect a card the user already dismissed or that scrolled out of the window.
        if (isUpdate && !existing) return;
        const node = existing ?? store.create(relayId, 'Notification');
        node.setValue(relayId, 'id');
        node.setValue(severity ?? 'INFO', 'severity');
        node.setValue(title, 'title');
        node.setValue(description, 'description');
        node.setValue(category, 'category');
        writeNotificationShapes(node, payload);

        if (isUpdate) {
          // A TERMINAL resolution means the approval was handled (this tab's chat card, another
          // tab, or another admin) — it needs no further attention, so retire it to the read
          // connection. A still-PENDING resolution is not that. Other in-place updates leave
          // createdAt, read state and connection membership untouched; the reactive tile reads
          // the refreshed fields.
          if (isApprovalResolved(resolution) && isUnreadRecord(node)) {
            makeMarkReadUpdater(relayId, getLiveConnectionPairs())(store);
            resolutionAutoRead = true;
          }
          return;
        }

        // A CREATED for a notification already read is a redelivery (ids are stable),
        // not a new fact — keep the fields fresh but don't resurrect it as unread.
        if (isReadStatus(existing?.getValue('status'))) {
          redeliveredAsRead = true;
          return;
        }

        node.setValue(createdAtSeconds, 'createdAt');
        setReadStatus(node, NotificationReadStatus.UNREAD);

        if (suppress) {
          // Never enters the unread connection, so no popup and no drawer entry; lands
          // directly in the read connection. It was never counted, so skip the decrement.
          makeMarkReadUpdater(relayId, getLiveConnectionPairs(), { adjustCount: false })(store);
          return;
        }

        const conn = ConnectionHandler.getConnection(
          store.getRoot(),
          NOTIFICATIONS_CONNECTION_KEY,
          UNFILTERED_NOTIFICATION_PAIR.unread,
        );
        if (!conn) {
          // Boot race or an errored drawer query: the node is written but the edge
          // has nowhere to go — the throttled refetch below lists it instead of
          // silently dropping the row while the badge moves.
          connectionMissing = true;
          return;
        }
        // Bump the sidebar bucket in the same transaction, and only when an edge
        // was actually inserted.
        if (prependNotificationEdge(store, conn, node, relayId)) {
          adjustUnreadCount(store, category, 1);
        }
      });

      // In-place update: no popup and no desktop mirror. When a resolution auto-read the
      // notification, persist it server-side and refresh badges either way so they stay
      // truthful even if the mutation fails — same contract as the suppress path below.
      if (isUpdate) {
        if (resolutionAutoRead) {
          commitMutation<MarkReadMutationType>(environmentRef.current, {
            mutation: markNotificationReadMutation,
            variables: { id: relayId },
            onCompleted: () => refreshCounts(),
            onError: () => refreshCounts(),
          });
        }
        return;
      }

      // Redelivered CREATED for an already-read notification: fields refreshed,
      // nothing to alert about again on any surface.
      if (redeliveredAsRead) return;

      if (connectionMissing) refetchNotificationsDrawer(environmentRef.current);

      // An active human at this session is looking at the app right now, so kill the
      // pending OS push rather than buzzing a phone about something already on screen.
      //
      // Placement is deliberate. ABOVE `suppress`: that branch cancels only as a side
      // effect of marking read, and once the read is gated on activity it may not fire
      // at all. BELOW the `isUpdate` return: NotificationBroadcaster.update() publishes
      // to NATS and never calls channelDispatcher.dispatch, so an UPDATED event enqueues
      // no push and a cancel there is a wasted round trip.
      //
      // Best-effort: the mutation plants a tombstone that wins even if it outraces the
      // enqueue, and losing it just means the push lands.
      // Mode-gated: `cancelPendingPush` is declared only in push-saas.graphqls. Firing it
      // in oss-tenant mode — the default — is an undefined mutation on every arrival.
      if (isSaasTenantMode() && isSessionActive({ idleAfterMs: ATTENTION_IDLE_MS })) {
        commitMutation<CancelPendingPushMutationType>(environmentRef.current, {
          mutation: cancelPendingPushMutation,
          variables: { notificationId: rawId },
          onError: error => {
            console.warn('[Notifications] cancelPendingPush failed:', error);
          },
        });
      }

      if (suppress) {
        // Persist the auto-read server-side; refresh sidebar badges either way
        // so they stay truthful even if the mutation fails. A failed read leaves the store
        // saying read and the server unread until the next drawer refetch.
        commitMutation<MarkReadMutationType>(environmentRef.current, {
          mutation: markNotificationReadMutation,
          variables: { id: relayId },
          onCompleted: () => refreshCounts(),
          onError: () => refreshCounts(),
        });
        return;
      }

      if (showDesktopPopupsRef.current) {
        maybeShowDesktopNotification(payload, relayId, title, description, action =>
          openNotificationTarget(action, relayId, {
            markRead: id => markReadRef.current(id),
            navigate: route => routerRef.current.push(route),
          }),
        );
      }

      // A new unread row: the `/notifications` page shows it on page 1 of its New tab.
      signalNotificationsPage('created');

      // The bucket was already bumped locally (above) so the sidebar is instantly consistent
      // with the drawer; reconcile against the authoritative server counts (cross-tab/drift).
      refreshCounts();
    }, []),
  );

  return null;
}
