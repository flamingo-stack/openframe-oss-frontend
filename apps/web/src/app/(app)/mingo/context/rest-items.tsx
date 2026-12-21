'use client';

import { OPENFRAME_RECORD_KIND } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
/**
 * REST / ai-agent-GraphQL context items via TanStack Query suspense hooks:
 *   • Ticket — `/chat/graphql` (ai-agent), cursor pagination.
 *   • Policy — Fleet REST, server-side search, full list → client paging.
 *   • Query  — Fleet REST, server-side search + `page`/`per_page` paging.
 *
 * Suspense hooks suspend on initial load (→ the picker's skeleton) and throw on
 * error (→ the picker's error boundary).
 */
import type { ChatContextItem } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { ContextItemsList } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useSuspenseInfiniteQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { formatTicketRef } from '@/app/(app)/tickets/utils/ticket-ref';
import { apiClient } from '@/lib/api-client';
import { fleetApiClient } from '@/lib/fleet-api-client';
import { type ContextItemsProps, MINGO_CONTEXT_PAGE_SIZE } from './items-shared';

// ───────────────────────────── Ticket ───────────────────────────────────────

const TICKETS_QUERY = `
  query MingoContextTickets($search: String, $first: Int, $after: String) {
    tickets(search: $search, first: $first, after: $after) {
      edges { node { ticketId ticketNumber title statusDefinition { name } } }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

interface GraphQlEnvelope<T> {
  data?: T;
  errors?: Array<{ message: string }>;
}
interface TicketsData {
  tickets?: {
    edges?: Array<{
      node: { ticketId: string; ticketNumber?: number; title?: string; statusDefinition?: { name: string } | null };
    }>;
    pageInfo?: { hasNextPage?: boolean; endCursor?: string | null };
  };
}

async function fetchTicketsPage(
  query: string,
  cursor: string | null,
  pageSize: number,
): Promise<{ items: ChatContextItem[]; nextCursor: string | null }> {
  const res = await apiClient.post<GraphQlEnvelope<TicketsData>>('/chat/graphql', {
    query: TICKETS_QUERY,
    variables: {
      search: query || undefined,
      first: pageSize,
      after: cursor ?? undefined,
    },
  });
  if (!res.ok) throw new Error(res.error || 'Failed to load tickets');
  if (res.data?.errors?.length) throw new Error(res.data.errors[0].message);
  const conn = res.data?.data?.tickets;
  const items = (conn?.edges ?? []).map(e => ({
    type: OPENFRAME_RECORD_KIND.TICKET,
    // Raw: the server matches an `record://ticket/<id>` record link literally against
    // the raw ticket id, so a global id would leave the mention as plain text.
    id: e.node.ticketId,
    // The picked label becomes the chip's fallback label, so it carries the
    // number the same way the resolved chip does.
    label: formatTicketRef(e.node, e.node.ticketId),
    description: e.node.statusDefinition?.name || undefined,
  }));
  return { items, nextCursor: conn?.pageInfo?.hasNextPage ? (conn.pageInfo.endCursor ?? null) : null };
}

export function TicketItems({
  query,
  selectedKeys,
  onToggle,
  atLimit,
  pageSize = MINGO_CONTEXT_PAGE_SIZE,
}: ContextItemsProps) {
  const q = useSuspenseInfiniteQuery({
    queryKey: ['mingo-context', 'tickets', query, pageSize],
    queryFn: ({ pageParam }) => fetchTicketsPage(query, pageParam, pageSize),
    initialPageParam: null as string | null,
    getNextPageParam: last => last.nextCursor,
    staleTime: 30 * 1000,
  });
  const items = useMemo(() => q.data.pages.flatMap(p => p.items), [q.data]);
  return (
    <ContextItemsList
      items={items}
      selectedKeys={selectedKeys}
      onToggle={onToggle}
      atLimit={atLimit}
      hasMore={q.hasNextPage}
      onLoadMore={() => q.fetchNextPage()}
      loadingMore={q.isFetchingNextPage}
      emptyLabel="No tickets"
    />
  );
}

// ───────────────────────────── Policy ───────────────────────────────────────

async function fetchPoliciesPage(
  query: string,
  page: number,
  pageSize: number,
): Promise<{ items: ChatContextItem[]; hasMore: boolean }> {
  const res = await fleetApiClient.getPolicies({ ...(query ? { query } : {}), page, per_page: pageSize });
  if (!res.ok) throw new Error(res.error || 'Failed to load policies');
  const items = (res.data?.policies ?? []).map(pol => ({
    type: OPENFRAME_RECORD_KIND.POLICY,
    id: String(pol.id),
    label: pol.name || String(pol.id),
    description: pol.description || undefined,
  }));
  return { items, hasMore: items.length === pageSize };
}

export function PolicyItems({
  query,
  selectedKeys,
  onToggle,
  atLimit,
  pageSize = MINGO_CONTEXT_PAGE_SIZE,
}: ContextItemsProps) {
  const q = useSuspenseInfiniteQuery({
    queryKey: ['mingo-context', 'policies', query, pageSize],
    queryFn: ({ pageParam }) => fetchPoliciesPage(query, pageParam, pageSize),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.hasMore ? all.length : undefined),
    staleTime: 30 * 1000,
  });
  const items = useMemo(() => q.data.pages.flatMap(p => p.items), [q.data]);
  return (
    <ContextItemsList
      items={items}
      selectedKeys={selectedKeys}
      onToggle={onToggle}
      atLimit={atLimit}
      hasMore={q.hasNextPage}
      onLoadMore={() => q.fetchNextPage()}
      loadingMore={q.isFetchingNextPage}
      emptyLabel="No policies"
    />
  );
}

// ───────────────────────────── Query ────────────────────────────────────────

async function fetchQueriesPage(
  query: string,
  page: number,
  pageSize: number,
): Promise<{ items: ChatContextItem[]; hasMore: boolean }> {
  const res = await fleetApiClient.getQueries({ ...(query ? { query } : {}), page, per_page: pageSize });
  if (!res.ok) throw new Error(res.error || 'Failed to load queries');
  const items = (res.data?.queries ?? []).map(q => ({
    type: OPENFRAME_RECORD_KIND.QUERY,
    id: String(q.id),
    label: q.name || String(q.id),
    description: q.description || undefined,
  }));
  return { items, hasMore: items.length === pageSize };
}

export function QueryItems({
  query,
  selectedKeys,
  onToggle,
  atLimit,
  pageSize = MINGO_CONTEXT_PAGE_SIZE,
}: ContextItemsProps) {
  const q = useSuspenseInfiniteQuery({
    queryKey: ['mingo-context', 'queries', query, pageSize],
    queryFn: ({ pageParam }) => fetchQueriesPage(query, pageParam, pageSize),
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.hasMore ? all.length : undefined),
    staleTime: 30 * 1000,
  });
  const items = useMemo(() => q.data.pages.flatMap(p => p.items), [q.data]);
  return (
    <ContextItemsList
      items={items}
      selectedKeys={selectedKeys}
      onToggle={onToggle}
      atLimit={atLimit}
      hasMore={q.hasNextPage}
      onLoadMore={() => q.fetchNextPage()}
      loadingMore={q.isFetchingNextPage}
      emptyLabel="No queries"
    />
  );
}
