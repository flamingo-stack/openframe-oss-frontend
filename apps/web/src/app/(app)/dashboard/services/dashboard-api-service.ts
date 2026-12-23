'use client';

import {
  DEFAULT_DASHBOARD_STATUSES,
  DEVICE_CONNECTIVITY,
  DEVICE_STATUS,
  expandDeviceStatuses,
  TRASH_STATUSES,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import { extractGraphQlData } from '@/app/(app)/tickets/utils/graphql';
import { isAccessRefusal } from '@/lib/access';
import { apiClient } from '@/lib/api-client';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { fetchDeviceStatusCounts } from '../../devices/queries/devices-api';
import type { GraphQlResponse } from '../../devices/types/device.types';
import { API_ENDPOINTS } from '../../tickets/constants';
import { GET_TICKET_STATISTICS_QUERY } from '../../tickets/queries/ticket-queries';
import {
  kindColorFromStatistics,
  kindCountsFromStatistics,
  resolvedCountFromStatistics,
  TICKET_STATUS_KIND,
  type TicketStatisticsCounts,
} from '../../tickets/utils/ticket-statistics';

// ============ Types ============

export interface DashboardDeviceStats {
  total: number;
  active: number;
  inactive: number;
  pending: number;
  trash: number;
  activePercentage: number;
  inactivePercentage: number;
  pendingPercentage: number;
  trashPercentage: number;
}

export interface DashboardTicketStats {
  total: number;
  resolved: number;
  avgResolveTime: string;
  avgFaeRate: number;
  resolvedPercentage: number;
  // Lifecycle (custom-status) kind breakdown — populated when the ticket-statuses feature is on.
  aiAssistance: number;
  techRequired: number;
  otherStatuses: number;
  techRequiredColor?: string;
}

interface TicketStatsResponse {
  ticketStatistics: TicketStatisticsCounts & {
    totalCount: number;
    averageResolutionTimeFormatted: string;
    averageRating: number;
  };
}

// ============ Dashboard API Service ============

class DashboardApiService {
  private static instance: DashboardApiService | null = null;

  static getInstance(): DashboardApiService {
    if (!DashboardApiService.instance) {
      DashboardApiService.instance = new DashboardApiService();
    }
    return DashboardApiService.instance;
  }

  private constructor() {}

  private handleApiError(error: unknown, operation: string): Error {
    if (error instanceof Error) {
      // Kept as it is, with its code: a refused read is not asked again.
      if (isAccessRefusal(error)) return error;
      return new Error(`${operation} failed: ${error.message}`);
    }
    return new Error(`${operation} failed: Unknown error occurred`);
  }

  /**
   * Device counts and status breakdown, via the shared device query layer.
   */
  async fetchDeviceStats(): Promise<DashboardDeviceStats> {
    try {
      // Online / Offline are the managed devices split by whether they are online right now; Pending and Trash
      // are lifecycle buckets of the whole dashboard set.
      const [counts, managed] = await Promise.all([
        fetchDeviceStatusCounts({ statuses: [...DEFAULT_DASHBOARD_STATUSES] }),
        fetchDeviceStatusCounts({ statuses: [DEVICE_STATUS.MANAGED] }),
      ]);

      const total = counts.filteredCount;
      const countFor = (value: string) => counts.byStatus.get(value) ?? 0;
      const toPercentage = (count: number) => (total > 0 ? Math.round((count / total) * 100) : 0);

      const active = managed.byConnectivity.get(DEVICE_CONNECTIVITY.ONLINE) ?? 0;
      const inactive = managed.byConnectivity.get(DEVICE_CONNECTIVITY.OFFLINE) ?? 0;
      const pending = countFor(DEVICE_STATUS.PENDING);
      // The Trash card counts what the Trash lists, in backend values (DELETED stands for the legacy ARCHIVED too).
      // `managedSupported` only decides whether MANAGED itself goes out in a filter; a count sums every value: `true`.
      const trash = expandDeviceStatuses(TRASH_STATUSES, true).reduce((sum, status) => sum + countFor(status), 0);

      return {
        total,
        active,
        inactive,
        pending,
        trash,
        activePercentage: toPercentage(active),
        inactivePercentage: toPercentage(inactive),
        pendingPercentage: toPercentage(pending),
        trashPercentage: toPercentage(trash),
      };
    } catch (error) {
      throw this.handleApiError(error, 'Device stats fetch');
    }
  }

  /**
   * Fetch ticket statistics for SaaS mode.
   * Previously hit the legacy `dialogStatistics` query — replaced with
   * `ticketStatistics` after the backend split tickets out from dialogs.
   */
  async fetchTicketStats(): Promise<DashboardTicketStats> {
    try {
      const response = await apiClient.post<GraphQlResponse<TicketStatsResponse>>(API_ENDPOINTS.GRAPHQL, {
        query: GET_TICKET_STATISTICS_QUERY,
      });

      // Figures that came with an error beside them are still shown; without them the error is the answer.
      const data =
        (response.ok ? response.data?.data?.ticketStatistics : undefined) ??
        extractGraphQlData(response).ticketStatistics;
      if (!data) {
        throw new Error('Invalid ticket stats response structure');
      }

      const total = data.totalCount || 0;
      const resolved = resolvedCountFromStatistics(data);
      const kinds = kindCountsFromStatistics(data);

      return {
        total,
        resolved,
        avgResolveTime: data.averageResolutionTimeFormatted || EMPTY_VALUE,
        avgFaeRate: typeof data.averageRating === 'number' ? Number(data.averageRating.toFixed(1)) : 0,
        resolvedPercentage: total > 0 ? Math.round((resolved / total) * 100) : 0,
        aiAssistance: kinds.aiAssistance,
        techRequired: kinds.techRequired,
        otherStatuses: kinds.otherStatuses,
        techRequiredColor: kindColorFromStatistics(data, TICKET_STATUS_KIND.TECH_REQUIRED),
      };
    } catch (error) {
      throw this.handleApiError(error, 'Ticket stats fetch');
    }
  }
}

export const dashboardApiService = DashboardApiService.getInstance();
