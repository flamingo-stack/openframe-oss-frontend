/* oxlint-disable max-lines -- Over 300 lines since before the limit (2026-11-23). Split it by responsibility when you
 * work on it, and never let it grow. */
/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import type { QueryResultRow, TestRunStopReason } from '@flamingo-stack/openframe-frontend-core';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { extractGraphQlData, type GraphQlResponse } from '@/app/(app)/tickets/utils/graphql';
import { apiClient } from '@/lib/api-client';
import { fleetApiClient } from '@/lib/fleet-api-client';
import { pluralize } from '@/lib/pluralize';
import { getAccessTokenSync, isBearerAuthMode } from '@/lib/token-store';

// ── Types ──────────────────────────────────────────────────────────

export interface CampaignError {
  host_id: number;
  host_display_name: string;
  osquery_version: string;
  error: string;
}

export interface CampaignEmptyResult {
  host_id: number;
  host_display_name: string;
}

export interface CampaignTotals {
  count: number;
  online: number;
  offline: number;
  missing_in_action: number;
}

interface CampaignMessage {
  type: 'totals' | 'result' | 'status' | 'error';
  /**
   * Fleet's live-query envelope. One field set per `type` — totals counters, a
   * host result, or an error — so every branch below reads what its own case
   * carries and nothing is guaranteed across them.
   */
  data: {
    count?: number;
    online?: number;
    offline?: number;
    missing_in_action?: number;
    error?: string | null;
    host?: { id?: number; display_name?: string; osquery_version?: string };
    rows?: Record<string, unknown>[];
    status?: 'pending' | 'finished';
  };
}

type SockJsConnectionState = 'disconnected' | 'connecting' | 'connected';

// ── SockJS frame helpers ──────────────────────────────────────────

function buildWsUrl(httpUrl: string): string {
  return httpUrl.replace(/^http/, 'ws');
}

function encodeSockJsMessage(msg: object): string {
  return JSON.stringify([JSON.stringify(msg)]);
}

function parseSockJsFrame(raw: string): {
  type: 'open' | 'data' | 'heartbeat' | 'close';
  messages?: CampaignMessage[];
  closeInfo?: [number, string];
} | null {
  if (!raw || raw.length === 0) return null;
  const ch = raw[0];
  if (ch === 'o') return { type: 'open' };
  if (ch === 'h') return { type: 'heartbeat' };
  if (ch === 'a') {
    try {
      const strings = JSON.parse(raw.slice(1)) as string[];
      const messages = strings.map(s => JSON.parse(s) as CampaignMessage);
      return { type: 'data', messages };
    } catch {
      return null;
    }
  }
  if (ch === 'c') {
    try {
      return { type: 'close', closeInfo: JSON.parse(raw.slice(1)) as [number, string] };
    } catch {
      return null;
    }
  }
  return null;
}

export interface UseLiveCampaignReturn {
  /** Resolves true once the campaign is created and streaming starts; false on validation/setup failure. */
  startCampaign: (sql: string, hostIds: number[]) => Promise<boolean>;
  /** User-initiated cancel (the Cancel Test button); internal finishes carry their own reason. */
  stopCampaign: () => void;
  /** Why the last run ended; null while idle/running. Feeds the lib's Status tag. */
  stopReason: TestRunStopReason | null;
  isRunning: boolean;
  startedAt: Date | null;
  results: QueryResultRow[];
  errors: CampaignError[];
  emptyResults: CampaignEmptyResult[];
  totals: CampaignTotals | null;
  hostsResponded: number;
  hostsFailed: number;
  connectionState: SockJsConnectionState;
  campaignStatus: '' | 'pending' | 'finished';
}

const CAMPAIGN_LIMIT = 250_000;
const CAMPAIGN_TIMEOUT_MS = 5 * 60 * 1000;

// ── Query keys ──────────────────────────────────────────────────────

export const FLEET_API_TOKEN_QUERY_KEY = ['fleet-api-token'] as const;

// ── Cached "All Hosts" label lookup ────────────────────────────────

let cachedAllHostsLabelId: number | null = null;

async function getAllHostsLabelId(): Promise<number> {
  if (cachedAllHostsLabelId !== null) return cachedAllHostsLabelId;

  const res = await fleetApiClient.getLabels();
  if (!res.ok || !res.data?.labels) {
    throw new Error('Failed to fetch Fleet labels');
  }

  const allHostsLabel = res.data.labels.find(
    l => l.label_membership_type === 'dynamic' && l.name.toLowerCase().includes('all'),
  );

  if (!allHostsLabel) {
    throw new Error('Could not find "All Hosts" label in Fleet');
  }

  cachedAllHostsLabelId = allHostsLabel.id;
  return allHostsLabel.id;
}

// ── Fleet API token fetch ─────────────────────────────────────────

const GET_FLEET_API_TOKEN_QUERY = `
  query GetFleetApiToken {
    integratedTools(search: "fleetmdm") {
      tools {
        id
        toolType
        credentials {
          apiKey {
            key
          }
        }
      }
    }
  }
`;

async function fetchFleetApiToken(): Promise<string> {
  const response = await apiClient.post<
    GraphQlResponse<{
      integratedTools: {
        tools: Array<{
          id: string;
          toolType: string;
          credentials?: { apiKey?: { key: string } | null } | null;
        }>;
      };
    }>
    // oxlint-disable-next-line eslint-js/no-restricted-syntax -- lint reports the address below; older than the rule, moves to Relay when the feature is reworked
  >('/api/graphql', {
    query: GET_FLEET_API_TOKEN_QUERY,
  });

  const tools = extractGraphQlData(response).integratedTools?.tools ?? [];
  const fleetTool = tools.find(t => t.toolType === 'FLEET_MDM' || t.id === 'fleetmdm-server');
  const token = fleetTool?.credentials?.apiKey?.key;

  if (!token) {
    throw new Error('Fleet MDM API token not found');
  }

  return token;
}

// ── Hook ───────────────────────────────────────────────────────────

export interface UseLiveCampaignOptions {
  /**
   * Names a host in result, error and empty-result rows. Fleet only knows its own
   * display name; the caller that has the device registry resolves the SSOT name
   * (nickname first) and falls back to the Fleet name it is handed.
   */
  hostName?: (host: { id: number; fleetName: string }) => string;
}

export function useLiveCampaign({ hostName }: UseLiveCampaignOptions = {}): UseLiveCampaignReturn {
  const { toast } = useToast();

  const { data: fleetApiToken } = useQuery({
    queryKey: FLEET_API_TOKEN_QUERY_KEY,
    queryFn: fetchFleetApiToken,
    staleTime: Number.POSITIVE_INFINITY,
  });

  const [isRunning, setIsRunning] = useState(false);
  const [startedAt, setStartedAt] = useState<Date | null>(null);
  const [results, setResults] = useState<QueryResultRow[]>([]);
  const [errors, setErrors] = useState<CampaignError[]>([]);
  const [emptyResults, setEmptyResults] = useState<CampaignEmptyResult[]>([]);
  const [totals, setTotals] = useState<CampaignTotals | null>(null);
  const [hostsResponded, setHostsResponded] = useState(0);
  const [hostsFailed, setHostsFailed] = useState(0);
  const [connectionState, setConnectionState] = useState<SockJsConnectionState>('disconnected');
  const [campaignStatus, setCampaignStatus] = useState<'' | 'pending' | 'finished'>('');
  const [stopReason, setStopReason] = useState<TestRunStopReason | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const previousDataRef = useRef<string | null>(null);
  const responseCountRef = useRef({ results: 0, errors: 0 });
  const campaignIdRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cleanup = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    previousDataRef.current = null;
    responseCountRef.current = { results: 0, errors: 0 };
    campaignIdRef.current = null;
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cleanup();
    };
  }, [cleanup]);

  /**
   * Terminal transition. Every path that ends a run goes through here with
   * its own reason — only 'completed' (the server's `status: finished`
   * message) may render as SUCCESS; a timeout, user cancel, or dropped
   * connection must not (results never arrived, e.g. when osquery's result
   * publish is blocked upstream).
   */
  const finishCampaign = useCallback(
    (reason: TestRunStopReason) => {
      cleanup();
      if (isMountedRef.current) {
        setIsRunning(false);
        setCampaignStatus('finished');
        setStopReason(reason);
        setConnectionState('disconnected');
      }
    },
    [cleanup],
  );

  const stopCampaign = useCallback(() => {
    finishCampaign('canceled');
  }, [finishCampaign]);

  const nameHost = useCallback(
    (host: CampaignMessage['data']['host']) => {
      const fleetName = host?.display_name || 'Unknown';
      return (host?.id !== undefined && hostName?.({ id: host.id, fleetName })) || fleetName;
    },
    [hostName],
  );

  const handleCampaignMessage = useCallback(
    (msg: CampaignMessage) => {
      if (!isMountedRef.current) return;

      switch (msg.type) {
        case 'totals': {
          setTotals({
            count: msg.data.count ?? 0,
            online: msg.data.online ?? 0,
            offline: msg.data.offline ?? 0,
            missing_in_action: msg.data.missing_in_action ?? 0,
          });
          break;
        }

        case 'result': {
          // Check campaign limit
          const count = responseCountRef.current;
          if (count.results + count.errors >= CAMPAIGN_LIMIT) {
            toast({
              title: 'Campaign limit reached',
              description: `Stopped after ${pluralize(CAMPAIGN_LIMIT, 'result')}`,
              variant: 'destructive',
            });
            finishCampaign('completed');
            return;
          }

          const hasError = msg.data.error != null;
          if (hasError) {
            const err: CampaignError = {
              host_id: msg.data.host?.id ?? 0,
              host_display_name: nameHost(msg.data.host),
              osquery_version: msg.data.host?.osquery_version || '',
              error: msg.data.error || 'Error details require osquery 4.4.0+',
            };
            setErrors(prev => [...prev, err]);
            setHostsFailed(prev => prev + 1);
            count.errors++;
          } else {
            const rows: QueryResultRow[] = (msg.data.rows || []).map((row: Record<string, unknown>) => ({
              host_display_name: nameHost(msg.data.host),
              ...row,
            }));
            if (rows.length === 0) {
              setEmptyResults(prev => [
                ...prev,
                {
                  host_id: msg.data.host?.id ?? 0,
                  host_display_name: nameHost(msg.data.host),
                },
              ]);
            }
            setResults(prev => [...prev, ...rows]);
            setHostsResponded(prev => prev + 1);
            count.results += rows.length;
          }
          break;
        }

        case 'status': {
          setCampaignStatus(msg.data.status ?? '');
          if (msg.data.status === 'finished') {
            finishCampaign('completed');
          }
          break;
        }

        case 'error': {
          const errorStr = typeof msg.data === 'string' ? msg.data : 'Unknown campaign error';
          toast({
            title: 'Campaign Error',
            description: errorStr,
            variant: 'destructive',
          });
          break;
        }
      }
    },
    [finishCampaign, nameHost, toast],
  );

  const startCampaign = useCallback(
    async (sql: string, hostIds: number[]) => {
      if (!sql.trim()) {
        toast({ title: 'Query is required', description: 'Enter a query before testing', variant: 'destructive' });
        return false;
      }

      if (!fleetApiToken) {
        toast({ title: 'Fleet API token not available', description: 'Please try again', variant: 'destructive' });
        return false;
      }

      // Reset state
      cleanup();
      setResults([]);
      setErrors([]);
      setEmptyResults([]);
      setTotals(null);
      setHostsResponded(0);
      setHostsFailed(0);
      setCampaignStatus('');
      setStopReason(null);
      setConnectionState('disconnected');
      setStartedAt(null);

      try {
        // 1. Build target selection — use selected hosts if provided, otherwise fall back to all hosts
        const selected =
          hostIds.length > 0
            ? { hosts: hostIds, labels: [], teams: [] }
            : { hosts: [], labels: [await getAllHostsLabelId()], teams: [] };

        // 2. Create campaign
        const res = await fleetApiClient.runLiveQuery({
          query: sql,
          query_id: null,
          selected,
        });

        if (!res.ok || !res.data?.campaign) {
          throw new Error(res.error || 'Failed to create live campaign');
        }

        const campaignId = res.data.campaign.id;
        campaignIdRef.current = campaignId;

        // 3. Start campaign state
        setStartedAt(new Date());
        setIsRunning(true);

        // 4. Open native WebSocket with SockJS framing
        let wsUrl = buildWsUrl(fleetApiClient.getSockJsUrl());
        if (isBearerAuthMode()) {
          const devToken = getAccessTokenSync();
          if (devToken) wsUrl += `?authorization=${encodeURIComponent(devToken)}`;
        }

        setConnectionState('connecting');
        const socket = new WebSocket(wsUrl);
        wsRef.current = socket;

        timeoutRef.current = setTimeout(() => {
          if (isMountedRef.current && campaignIdRef.current === campaignId) {
            toast({
              title: 'Test Timed Out',
              description: 'Live query stopped after 5 minutes',
              variant: 'destructive',
            });
            finishCampaign('timeout');
          }
        }, CAMPAIGN_TIMEOUT_MS);

        socket.onopen = () => {
          if (!isMountedRef.current) return;
          // WebSocket transport open — wait for SockJS 'o' frame before sending
        };

        socket.onmessage = (event: MessageEvent) => {
          const raw = typeof event.data === 'string' ? event.data : '';

          // Deduplication
          if (raw === previousDataRef.current) return;
          previousDataRef.current = raw;

          const frame = parseSockJsFrame(raw);
          if (!frame) return;

          switch (frame.type) {
            case 'open': {
              setConnectionState('connected');
              socket.send(encodeSockJsMessage({ type: 'auth', data: { token: fleetApiToken } }));
              socket.send(encodeSockJsMessage({ type: 'select_campaign', data: { campaign_id: campaignId } }));
              break;
            }
            case 'data':
              frame.messages?.forEach(msg => {
                handleCampaignMessage(msg);
              });
              break;
            case 'heartbeat':
              break;
            case 'close':
              socket.close();
              break;
          }
        };

        socket.onerror = () => {
          if (isMountedRef.current) {
            toast({
              title: 'WebSocket Error',
              description: 'Connection error during live campaign',
              variant: 'destructive',
            });
          }
        };

        socket.onclose = () => {
          // Connection dropped before the server reported 'finished' (a
          // natural finish cleans up first, clearing campaignIdRef) — the
          // run's outcome is unknown, so it is an error, not a success.
          if (isMountedRef.current && campaignIdRef.current === campaignId) {
            finishCampaign('error');
          }
        };

        return true;
      } catch (error) {
        finishCampaign('error');
        if (isMountedRef.current) {
          const message = error instanceof Error ? error.message : 'Failed to start campaign';
          toast({ title: 'Test Failed', description: message, variant: 'destructive' });
        }
        return false;
      }
    },
    [cleanup, fleetApiToken, handleCampaignMessage, finishCampaign, toast],
  );

  return {
    startCampaign,
    stopCampaign,
    stopReason,
    isRunning,
    startedAt,
    results,
    errors,
    emptyResults,
    totals,
    hostsResponded,
    hostsFailed,
    connectionState,
    campaignStatus,
  };
}
