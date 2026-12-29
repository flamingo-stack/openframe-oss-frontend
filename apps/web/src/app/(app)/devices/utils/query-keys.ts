'use client';

import type { DeviceFilterInput } from '@flamingo-stack/openframe-frontend-core/components/features';
import type { QueryClient } from '@tanstack/react-query';
import { dashboardQueryKeys } from '@/app/(app)/dashboard/utils/query-keys';
import { bumpDeviceEpoch } from './device-refresh';

/**
 * Every REACT-QUERY device read hangs off the `['devices']` root — the bounded
 * page, the whole-fleet walk, details and counters. (The list, the pickers and
 * the filter facets are Relay, and refresh via the device epoch instead — see
 * `invalidateDeviceQueries` below.) That single prefix is what lets one call
 * refresh every react-query device surface; a device query keyed outside it
 * silently keeps serving stale data after an archive or delete, which is how the
 * screens drifted apart in the first place.
 *
 * Adding a device query means adding its key here, never inventing a literal at
 * the call site.
 */
export const deviceQueryKeys = {
  all: ['devices'] as const,

  lists: () => [...deviceQueryKeys.all, 'list'] as const,
  /** Single bounded page (the ticket-form device autocomplete). */
  page: (filter: DeviceFilterInput, search: string, first: number) =>
    [...deviceQueryKeys.lists(), 'page', filter, search, first] as const,
  /** Whole fleet matching a filter, fetched by following the cursor. */
  full: (filter: DeviceFilterInput) => [...deviceQueryKeys.lists(), 'full', filter] as const,

  detail: (machineId: string) => [...deviceQueryKeys.all, 'detail', machineId] as const,
  /**
   * The device page's read, under `detail` so invalidating that refreshes it. `tools`: whether it reads Fleet and
   * MeshCentral (what the person may do decides), so an answer known only after the first read re-reads at once.
   */
  detailRead: (machineId: string, tools: { fleet: boolean; mesh: boolean }) =>
    [...deviceQueryKeys.detail(machineId), tools] as const,
  /** One device's package managers (the Tools tab's own read, outside the detail poll). */
  packageManagers: (machineId: string) => [...deviceQueryKeys.all, 'package-managers', machineId] as const,

  /** Remote sessions of one device (the Remote Sessions tab). */
  sessionRecordings: (deviceId: string) => [...deviceQueryKeys.all, 'session-recordings', deviceId] as const,
  /** One recording's detail (the player page). */
  sessionRecording: (recordingId: string) =>
    [...deviceQueryKeys.all, 'session-recordings', 'detail', recordingId] as const,
  /** One session the live session page follows. */
  liveSession: (sessionId: string) => [...deviceQueryKeys.all, 'session-recordings', 'live', sessionId] as const,
  /** The tenant's running sessions under the tenant-wide list's filter (its LIVE rows). */
  tenantLiveSessions: (filter: object) =>
    [...deviceQueryKeys.all, 'session-recordings', 'tenant-live', filter] as const,
  /** The session timeline a recording page lists (the Session Events list and the track markers). */
  sessionEvents: (recordingId: string) =>
    [...deviceQueryKeys.all, 'session-recordings', 'events', recordingId] as const,
  /** The tickets linked to the session a recording page shows (the Assigned Tickets table). */
  recordingTickets: (recordingId: string) =>
    [...deviceQueryKeys.all, 'session-recordings', 'tickets', recordingId] as const,
  /** The tenant's recording storage (the device page's "storage full" banner). */
  recordingStorage: () => [...deviceQueryKeys.all, 'session-recordings', 'storage'] as const,

  counts: () => [...deviceQueryKeys.all, 'counts'] as const,
  countsBy: (filter: DeviceFilterInput) => [...deviceQueryKeys.counts(), filter] as const,
  /** Dashboard status breakdown (total / online / offline / pending / archived). */
  stats: () => [...deviceQueryKeys.all, 'stats'] as const,

  /** How many installer files and links of one customer still work (New Device's Installer File method). */
  installerActiveFiles: (organizationId: string) =>
    [...deviceQueryKeys.all, 'installer-files', 'active', organizationId] as const,
} as const;

/**
 * Refresh every surface that shows device data after a device mutation.
 *
 * Device reads are split across TWO caches, and a mutation has to reach both:
 *
 * - **Relay** owns the list, the facets and the pickers. Bumping the device
 *   epoch changes the `fetchKey` those queries pass, which is the only thing
 *   that refetches a query already on screen — `store.invalidateStore()` does
 *   NOT, because `QueryResource` returns its retained entry without re-checking
 *   staleness. See `device-refresh.ts`.
 * - **react-query** owns the whole-fleet lookup, the detail page, the counters,
 *   and the customers overview (one query joining organization rows to device
 *   counts, hence the dashboard key).
 *
 * Active views refetch immediately, inactive ones on next mount — no view needs
 * to wire its own refetch callback.
 */
export function invalidateDeviceQueries(queryClient: QueryClient): void {
  bumpDeviceEpoch();
  queryClient.invalidateQueries({ queryKey: deviceQueryKeys.all });
  queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.orgStatsAll() });
}
