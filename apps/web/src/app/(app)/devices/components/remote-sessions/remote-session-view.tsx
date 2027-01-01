/* oxlint-disable max-lines -- Over 300 lines since before the limit (2026-11-23). Split it by responsibility when you
 * work on it, and never let it grow. */
/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import {
  type ActionsMenuGroup,
  NotFoundError,
  PageLayout,
  type PageActionButton,
} from '@flamingo-stack/openframe-frontend-core';
import {
  AssignTicketModal,
  KeepRecordingModal,
  ReleaseKeepingModal,
  type RemoteSessionEvent,
  RemoteSessionEventList,
  RemoteSessionTimelineMarkers,
  UnassignTicketModal,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import {
  LockIcon,
  PlusCircleIcon,
  TrashIcon,
  UnlockIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { LoadError, LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce, useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn, FullscreenSwitchController } from '@flamingo-stack/openframe-frontend-core/utils';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTicketSearchOptions } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { leavePageOrReplace, useSafeBack } from '@/app/hooks/use-safe-back';
import { tableLayoutFor, useTableGridGate } from '@/app/hooks/use-table-layout';
import { formatDate, formatDateTime } from '@/lib/format-date';
import { loadErrorProps, queryState } from '@/lib/query-state';
import { routes } from '@/lib/routes';
import {
  useAssignRecordingTickets,
  useRecordingTickets,
  useUnassignRecordingTicket,
} from '../../hooks/use-recording-tickets';
import { useRemoteAccessMockTools } from '../../hooks/use-remote-access-mock-tools';
import { useReportRecordingPlayed, useSessionEvents } from '../../hooks/use-session-events';
import {
  useDeleteRemoteSession,
  useKeepSessionRecording,
  useRecordingStorage,
  useReleaseSessionRecording,
  useSessionRecording,
} from '../../hooks/use-session-recordings';
import { MAX_ASSIGNED_TICKETS } from '../../services/recording-tickets-api-service';
import { sessionRecordingsApiService } from '../../services/session-recordings-api-service';
import { RecordingNotFoundError } from '../../services/session-recordings-service';
import { DeleteSessionDialog } from './delete-session-dialog';
import { DevLocalFileLoader } from './dev-local-file-loader';
import { formatResolution } from './format';
import { PlayerControls } from './player-controls';
import { RecordingAuditSection } from './recording-audit-section';
import { keepReasonText, keptUsageText, releaseDueOn } from './recording-keep';
import { RecordingMetaCard } from './recording-meta-card';
import { RecordingPlayer } from './recording-player';
import type { RecordingTicket } from './recording-tickets';
import { RecordingTicketsSection } from './recording-tickets-section';
import { SessionChat } from './session-chat';
import { activeSessionEventId, placeSessionEvents } from './session-events';
import { canDeleteSession, canKeepSession } from './session-status';
import { useRecordingPlayer } from './use-recording-player';

interface RemoteSessionViewProps {
  /** Null until the page knows it may ask (the recordings gate and the id): the view draws its loading state. */
  recordingId: string | null;
}

/**
 * The "Remote Session Recording" page (Figma 1728-42383 with the session chat,
 * 2164-113294 without it): the metadata card, then the player, then the chat
 * transcript when the session had a chat (under the player, not beside it), then the
 * Session Events list (the events also mark the player's track, and both
 * seek), then the session's audit log where the audit log is on, then the tickets
 * linked to the session.
 *
 * Fullscreen is the player element's own (`requestFullscreen` on it, not on the
 * document): the browser lifts it into the top layer, above the app's chrome. A
 * `fixed inset-0` overlay inside the page could not get there - on a page the
 * Mingo dock floats over, `<main>` carries the dock's fade mask, which clips
 * everything inside it to `<main>`'s box, and the dock and the sidebar stayed
 * over the video. The element is not moved, so the canvas never remounts.
 * The page still drops its header and other sections while the player is
 * fullscreen: element fullscreen does not make the rest of the page inert, and
 * their buttons would open dialogs under the player.
 */
export function RemoteSessionView({ recordingId }: RemoteSessionViewProps) {
  const handleBack = useSafeBack(routes.devices.list);
  // The new grid table (the assigned tickets), behind the app's one table flag; card rows while it is off.
  const tableGate = useTableGridGate();
  const { toast } = useToast();
  const recordingQuery = useSessionRecording(recordingId);
  const recording = recordingQuery.data;
  const query = queryState(recordingQuery);
  const { isOffline, error: loadError } = query;
  const isLoading = recordingId === null || query.isLoading;
  const player = useRecordingPlayer();
  // An unknown id, a deleted session, an expired or deleted file: the server
  // has nothing to show, which is a 404 rather than a load error to retry.
  const notFound = recordingQuery.error instanceof RecordingNotFoundError && player.state === 'empty';
  // Nothing to show but the error - unless local files were loaded in the meantime.
  const failedToLoad = (!!loadError || isOffline) && !notFound && player.state === 'empty';
  const searchParams = useSearchParams();
  // The local-file loader is not part of the design - it exists purely to test
  // the engine before the storage backend ships, so it hides behind the
  // temporary 'remote-access-mock-tools' flag plus an explicit `?dev=1`.
  const showMockTools = useRemoteAccessMockTools();
  const showDevLoader = showMockTools && searchParams.get('dev') === '1';

  const playerRef = useRef<HTMLDivElement>(null);
  const fullscreenControllerRef = useRef<FullscreenSwitchController | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isKeepOpen, setIsKeepOpen] = useState(false);
  const [isReleaseOpen, setIsReleaseOpen] = useState(false);
  const [isAssignOpen, setIsAssignOpen] = useState(false);
  const [ticketSearch, setTicketSearch] = useState('');
  const [unassignTarget, setUnassignTarget] = useState<RecordingTicket | null>(null);
  const router = useRouter();
  const deleteSession = useDeleteRemoteSession(recording?.deviceId ?? '');
  const keepRecording = useKeepSessionRecording(recording?.deviceId ?? '');
  const releaseRecording = useReleaseSessionRecording(recording?.deviceId ?? '');
  const storage = useRecordingStorage();
  const keep = recording?.keep ?? null;
  // Read once the page has the recording: a missing one has no timeline either.
  const sessionEvents = useSessionEvents(recording ? recordingId : null);
  const events = placeSessionEvents(sessionEvents, player.timeline);
  // By the server time, so an event in a file still downloading is reached once that file arrives.
  const seekToEvent = (event: RemoteSessionEvent) => {
    const clicked = sessionEvents.find(({ id }) => id === event.id);
    if (clicked) player.seekToTime(clicked.atMs);
  };
  const hasPlayback = player.state !== 'empty';
  // The recording, or its files, are still on their way: the controls strip keeps its place in its loading form.
  const awaitingPlayback = isLoading || (!!recording && recording.segments.length > 0 && !unavailable);
  const activeEventId = hasPlayback ? activeSessionEventId(events, player.currentMs) : null;
  useReportRecordingPlayed(recording?.id ?? null, player.state);
  const tickets = useRecordingTickets(recording ? recordingId : null).data ?? [];
  // RBAC: assigning and unassigning tickets, keeping, releasing and deleting a recording need Manage on Remote sessions.
  const manageRequires = usePermissionRequirement('REMOTE_SESSIONS_MANAGE');
  const assignTickets = useAssignRecordingTickets(recordingId ?? '');
  const unassignTicket = useUnassignRecordingTicket(recordingId ?? '');
  // The picker searches the tenant's tickets only while it is open, and offers none already linked.
  const ticketSearchResults = useTicketSearchOptions(useDebounce(ticketSearch, 300), undefined, isAssignOpen);
  const assignedTicketIds = new Set(tickets.map(ticket => ticket.id));
  const ticketOptions = ticketSearchResults.options.filter(option => !assignedTicketIds.has(option.value));

  // A session has a chat only when the technician and the employee wrote to each other during it, which most
  // sessions do not: with one, the transcript is a column beside the player on desktop.
  const showChat = !isFullscreen && !!recording && recording.chat.length > 0;
  const unavailableNote = unavailable ? 'The video is still being processed, check back in a moment' : null;
  // Delete lives in the "..." menu, for a session the server would let go (ended, not processing, not kept).
  const menuActions: ActionsMenuGroup[] =
    sessionRecordingsApiService.canDelete && recording && canDeleteSession(recording)
      ? [
          {
            requires: manageRequires,
            items: [
              {
                id: 'delete-session',
                label: 'Delete',
                // Per the design only the glyph is red; `danger` would colour the label too.
                icon: <TrashIcon className="h-full w-full text-ods-error" />,
                onClick: () => setIsDeleteOpen(true),
              },
            ],
          },
        ]
      : [];

  // Assign Ticket, then Keep Recording or Release Keeping once kept (Figma
  // 1755-93683 / 1755-94111); outline per the design, where `menu-primary`
  // would default to accent. While the recording is read the header draws the typical pair (a recording that is not
  // kept yet: Assign Ticket, Keep Recording), real and inert (`loadingActions`).
  const actions: PageActionButton[] = [];
  if (recording || isLoading) {
    actions.push({
      label: 'Assign Ticket',
      icon: <PlusCircleIcon size={24} />,
      variant: 'outline',
      onClick: () => setIsAssignOpen(true),
      requires: manageRequires,
    });
  }
  if (keep) {
    actions.push({
      label: 'Release Keeping',
      icon: <UnlockIcon size={24} />,
      variant: 'outline',
      onClick: () => setIsReleaseOpen(true),
      requires: manageRequires,
    });
  } else if (isLoading || (recording && canKeepSession(recording))) {
    actions.push({
      label: 'Keep Recording',
      icon: <LockIcon size={24} />,
      variant: 'outline',
      onClick: () => setIsKeepOpen(true),
      requires: manageRequires,
    });
  }

  // A denied request (iframe, permissions) is swallowed by the controller: not worth an error state.
  useEffect(() => {
    const controller = new FullscreenSwitchController({
      target: () => playerRef.current,
      onFullscreenChange: setIsFullscreen,
    });
    fullscreenControllerRef.current = controller;
    controller.attach();
    return () => {
      fullscreenControllerRef.current = null;
      controller.detach();
    };
  }, []);

  // Load the session's files once the detail arrives, oldest first: playback
  // starts on the first while the rest download one by one. When no file can
  // be fetched (still processing, or no storage) the
  // page shows the processing empty state, and in dev the local-file loader
  // can feed the player instead; a session missing only some files plays the
  // rest and says so.
  // Keyed on the session's files, not on the query result: a background
  // refetch hands back an equal detail as a new object, and reloading the same
  // files into the player restarts playback for nothing. The player's own
  // callbacks are not stable across renders either, hence the effect event.
  const segmentsKey = recording ? `${recordingId}:${recording.segments.map(segment => segment.id).join(',')}` : '';
  const loadFiles = useEffectEvent(async () => {
    if (!recording) return { failed: 0, total: 0 };
    const { failed } = await player.loadSegments(
      recording.segments.map(segment => () => sessionRecordingsApiService.downloadSegment(segment)),
    );
    return { failed, total: recording.segments.length };
  });
  useEffect(() => {
    if (!segmentsKey) return undefined;
    let cancelled = false;
    void (async () => {
      try {
        const { failed, total } = await loadFiles();
        if (!cancelled && failed > 0) {
          toast({
            title: 'Part of the recording is missing',
            description: `${failed} of ${total} files of this session could not be loaded.`,
            variant: 'warning',
          });
        }
      } catch {
        if (!cancelled) setUnavailable(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [segmentsKey, toast]);

  return (
    <PageLayout
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
      backButton={{ label: 'Back', onClick: handleBack }}
      title="Remote Session Recording"
      subtitle={recording ? formatDateTime(recording.startedAt) : undefined}
      loading={isLoading}
      subtitleRow="while-loading"
      showHeader={!isFullscreen}
      actionsVariant="menu-primary"
      actions={actions}
      loadingActions={isLoading}
      menuActions={menuActions}
    >
      {/* Outside the player wrapper so it stays usable when the recording itself
          failed to load - local files are how that case gets tested. */}
      {showDevLoader && !isFullscreen && (
        <DevLocalFileLoader
          onLoad={async buffers => {
            await player.loadSegments(buffers.map(buffer => () => Promise.resolve(buffer)));
            setUnavailable(false);
          }}
        />
      )}
      {notFound && <NotFoundError message="Recording not found" />}
      {/* A failed read: the page has nothing to play. */}
      {failedToLoad && (
        <LoadError
          {...loadErrorProps(isOffline, "Couldn't load this recording.", () => void recordingQuery.refetch())}
        />
      )}
      <div className={cn('contents', (failedToLoad || notFound) && 'hidden')}>
        {!isFullscreen && (isLoading || recording) && (
          <LoadingWhen loading={isLoading}>
            <RecordingMetaCard recording={recording ?? null} resolution={formatResolution(player.resolution)} />
          </LoadingWhen>
        )}
        {/* With a chat the player and the transcript are two columns on desktop, each under its own label; without
            one the player spans the page. */}
        <div
          className={cn(
            showChat ? 'grid gap-[var(--spacing-system-l)] content-lg:grid-cols-[minmax(0,1fr)_400px]' : 'contents',
          )}
        >
          <div className={cn(showChat ? 'flex min-w-0 flex-col gap-[var(--spacing-system-xxs)]' : 'contents')}>
            {showChat && <span className="text-ods-text-secondary text-h5">Video Session Recording</span>}
            {/* The player is ONE element per the mockup: the playback screen and
                the controls strip share a single bordered container. */}
            <div
              ref={playerRef}
              className={cn(
                'flex flex-col',
                isFullscreen ? 'ods-viewport-layer' : 'overflow-hidden rounded-[6px] border border-ods-border',
              )}
            >
              <RecordingPlayer
                player={player}
                unavailableNote={unavailableNote}
                className={isFullscreen ? 'min-h-0 flex-1' : 'aspect-video'}
              />
              {/* While the recording and its files are read the strip draws its loading form; the
              unavailable/processing screen (Figma 775-50606) has no controls - it is just the
              empty state on black. */}
              {(player.state !== 'empty' || awaitingPlayback) && (
                <div className="bg-ods-card px-[var(--spacing-system-sf)] pb-[var(--spacing-system-xs)] pt-[var(--spacing-system-s)]">
                  <LoadingWhen loading={player.state === 'empty'}>
                    <PlayerControls
                      state={player.state}
                      currentMs={player.currentMs}
                      durationMs={player.durationMs}
                      speed={player.speed}
                      isFullscreen={isFullscreen}
                      markers={
                        events.length > 0 && (
                          <RemoteSessionTimelineMarkers
                            events={events}
                            durationMs={player.durationMs}
                            onSelect={seekToEvent}
                          />
                        )
                      }
                      onTogglePlay={player.togglePlay}
                      onSeek={player.seek}
                      onStepBack={player.stepBack}
                      onStepForward={player.stepForward}
                      onSetSpeed={player.setSpeed}
                      onToggleFullscreen={() => fullscreenControllerRef.current?.toggle()}
                    />
                  </LoadingWhen>
                </div>
              )}
            </div>
          </div>
          {/* Only some sessions have a chat: its column is drawn once the recording answers. */}
          {showChat && (
            <div data-loading-optional className="flex min-w-0 flex-col">
              <SessionChat messages={recording.chat} employee={recording.employee} className="flex-1" />
            </div>
          )}
        </div>
        {/* Events and tickets: only some sessions have them, so neither is drawn while the recording is read. */}
        {!isFullscreen && events.length > 0 && (
          <div data-loading-optional>
            <RemoteSessionEventList
              events={events}
              activeEventId={activeEventId}
              // A row seeks only once there is a recording to seek in.
              onSelect={hasPlayback ? seekToEvent : undefined}
            />
          </div>
        )}
        {/* The session's audit log, once the recording answers (its session id). The section leaves itself out where the
            audit log is off and while the session has no events; `contents`, so it then takes no gap of the page. */}
        {!isFullscreen && recording && (
          <div className="contents" data-loading-optional="">
            <RecordingAuditSection sessionId={recording.id} startedAt={recording.startedAt} />
          </div>
        )}
        {/* With no ticket linked the whole section, title included, is left out. It also waits for the table flag's
            answer (it is drawn only once its tickets are read anyway), so its table never draws one layout and swaps. */}
        {!isFullscreen && tickets.length > 0 && tableGate !== 'loading' && (
          <div data-loading-optional>
            <RecordingTicketsSection
              tickets={tickets}
              onUnassign={setUnassignTarget}
              tableLayout={tableLayoutFor(tableGate)}
            />
          </div>
        )}
      </div>
      <AssignTicketModal
        isOpen={isAssignOpen}
        onClose={() => setIsAssignOpen(false)}
        options={ticketOptions}
        onSearch={setTicketSearch}
        loading={ticketSearchResults.isLoading}
        isPending={assignTickets.isPending}
        onConfirm={ticketIds => {
          if (!recording || ticketIds.length === 0) return;
          if (ticketIds.length > MAX_ASSIGNED_TICKETS) {
            toast({
              title: 'Too many tickets',
              description: `Assign up to ${MAX_ASSIGNED_TICKETS} tickets at a time.`,
              variant: 'destructive',
            });
            return;
          }
          assignTickets.mutate({ sessionId: recording.id, ticketIds }, { onSuccess: () => setIsAssignOpen(false) });
        }}
      />
      <UnassignTicketModal
        isOpen={unassignTarget !== null}
        onClose={() => setUnassignTarget(null)}
        isPending={unassignTicket.isPending}
        onConfirm={() => {
          if (!recording || !unassignTarget) return;
          unassignTicket.mutate(
            { sessionId: recording.id, ticketId: unassignTarget.id },
            { onSuccess: () => setUnassignTarget(null) },
          );
        }}
      />
      <KeepRecordingModal
        isOpen={isKeepOpen}
        onClose={() => setIsKeepOpen(false)}
        keptUsage={keptUsageText(storage.data)}
        isPending={keepRecording.isPending}
        onConfirm={selection => {
          if (!recording) return;
          keepRecording.mutate(
            { sessionId: recording.id, recordingId, selection },
            { onSuccess: () => setIsKeepOpen(false) },
          );
        }}
      />
      {keep && (
        <ReleaseKeepingModal
          isOpen={isReleaseOpen}
          onClose={() => setIsReleaseOpen(false)}
          keptBy={keep.keptBy}
          keptOn={formatDate(keep.keptAt)}
          reason={keepReasonText(keep)}
          expiresOn={formatDate(keep.expiresAtOnRelease)}
          dueOn={releaseDueOn(keep)}
          isPending={releaseRecording.isPending}
          onConfirm={() => {
            if (!recording) return;
            releaseRecording.mutate(
              { sessionId: recording.id, recordingId },
              { onSuccess: () => setIsReleaseOpen(false) },
            );
          }}
        />
      )}
      <DeleteSessionDialog
        open={isDeleteOpen}
        onOpenChange={setIsDeleteOpen}
        startedAt={recording?.startedAt ?? null}
        isPending={deleteSession.isPending}
        onConfirm={() => {
          if (!recording) return;
          deleteSession.mutate(
            { sessionId: recording.id, recordingId },
            {
              // Back to the list the page was opened from (the device's tab or
              // the tenant-wide page), without the session, past the entries
              // the page added for itself (the audit list's ticks and pages);
              // the device's tab when there is none. A refusal is toasted and
              // the page stays.
              onSuccess: () =>
                leavePageOrReplace(router, routes.devices.details(recording.deviceId, { tab: 'remote-sessions' })),
              onSettled: () => setIsDeleteOpen(false),
            },
          );
        }}
      />
    </PageLayout>
  );
}
