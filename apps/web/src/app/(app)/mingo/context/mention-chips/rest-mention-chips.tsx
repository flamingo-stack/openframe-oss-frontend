'use client';
/**
 * Self-fetching mention chips for the REST / ai-agent-GraphQL entity types. One
 * generic component (`RestMentionChip`) backed by a per-marker async resolver,
 * driven by a TanStack `useSuspenseQuery` so the skeleton/Suspense story matches
 * the Relay chips. A resolver answers the id on a failed response, so the chip
 * always renders, and always as a link: its page is known from the id alone.
 *
 * id semantics + routes (per the picker in `rest-items.tsx` / `relay-items.tsx`):
 *   - policy: fleet `getPolicy(policyId)`, /monitoring/policy/{id}
 *   - query: fleet `getQuery(queryId)`, /monitoring/query/{id}
 *   - ticket: ai-agent `ticket(id:)` GraphQL, /tickets/dialog?id={id}
 *
 * A script resolves through the Relay `GraphqlMentionChip` (`render-mention.tsx`).
 *
 * A policy or query chip for a role the gateway's Fleet proxy refuses (only the Owner and Admins pass it until
 * 17tkuw6b737) is drawn from what the message carries, with no read and no link: its page is closed to them too.
 */
import { OPENFRAME_RECORD_TYPE } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { RecordChip } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { ErrorBoundary } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useSuspenseQuery } from '@tanstack/react-query';
import { formatTicketRef } from '@/app/(app)/tickets/utils/ticket-ref';
import { useAdminRoleGate } from '@/app/hooks/use-permission-gate';
import { apiClient } from '@/lib/api-client';
import { fleetApiClient } from '@/lib/fleet-api-client';
import { routes } from '@/lib/routes';
import { FLEET_RECORD_KINDS } from '../context-types';

/** Each kind's page: known from the id alone, so a chip stays a link when its name cannot be read. */
const PAGES: Record<string, (id: string) => string> = {
  policy: routes.monitoring.policy,
  query: routes.monitoring.query,
  ticket: id => routes.tickets.dialog(encodeURIComponent(id)),
};

/** The record's name, or its id when it has none to show. */
async function resolvePolicy(id: string): Promise<string> {
  const res = await fleetApiClient.getPolicy(Number(id));
  return (res.ok && res.data?.policy?.name) || id;
}

async function resolveQuery(id: string): Promise<string> {
  const res = await fleetApiClient.getQuery(Number(id));
  // Fleet wraps the single-query response in `{ query: {...} }` (same as policies
  // under `policy`) — read the nested name, not a flat `res.data.name` (which is
  // always undefined → chip would show the bare id). See `use-query-details.ts`.
  const name = res.ok ? (res.data as unknown as { query?: { name?: string } }).query?.name : undefined;
  return name || id;
}

interface TicketEnvelope {
  data?: { ticket?: { title?: string; ticketNumber?: number } };
}
async function resolveTicket(id: string): Promise<string> {
  const res = await apiClient.post<TicketEnvelope>('/chat/graphql', {
    query: 'query MingoMentionTicket($id: ID!) { ticket(id: $id) { title ticketNumber } }',
    variables: { id },
  });
  const t = res.ok ? res.data?.data?.ticket : undefined;
  // `<number>: <title>` like the action modals; a miss degrades to the id so the
  // caller's `fallbackLabel` wins in `RestInner`.
  return formatTicketRef(t ?? {}, id);
}

const RESOLVERS: Record<string, (id: string) => Promise<string>> = {
  policy: resolvePolicy,
  query: resolveQuery,
  ticket: resolveTicket,
};

/** The markers whose resolver reads Fleet. */
const FLEET_MARKERS: ReadonlySet<string> = new Set(FLEET_RECORD_KINDS.map(kind => OPENFRAME_RECORD_TYPE[kind]));

interface RestMentionChipProps {
  marker: string;
  id: string;
  /** Known display name (e.g. a context item's picked label). Shown instead of
   *  the bare `id` when the live resolve can't find the entity. */
  fallbackLabel?: string;
}

/**
 * The chip's boundary: while its entity is fetched, the reader draws the chip itself (no label yet) in a loading
 * scope, where the `Tag` draws its own skeleton in the chip's box. Inline (a `span` with no box of its own: the chip
 * lives inside a `<p>`), and with no status of its own: a message can hold several chips loading at once, and a
 * "loading" read out mid-sentence for each would bury the message itself.
 */
function RestLoader(props: RestMentionChipProps) {
  return (
    <LoadingSuspense as="span" className="contents" status={false}>
      <RestReader {...props} />
    </LoadingSuspense>
  );
}

function RestReader(props: RestMentionChipProps) {
  const loading = useLoadingScope();
  const fleetDenied = useAdminRoleGate() === 'denied';
  // In a loading scope it draws the chip with no label and runs no read.
  if (loading) return <RecordChip type={props.marker} id={props.id} label="" loading />;
  if (fleetDenied && FLEET_MARKERS.has(props.marker)) {
    return <RecordChip type={props.marker} id={props.id} label={props.fallbackLabel || props.id} href={null} />;
  }
  return <RestInner {...props} />;
}

function RestInner({ marker, id, fallbackLabel }: RestMentionChipProps) {
  const { data: name } = useSuspenseQuery({
    queryKey: ['mingo-mention', marker, id],
    queryFn: () => RESOLVERS[marker](id),
    staleTime: 5 * 60 * 1000,
  });
  // A resolver answers the id when the lookup misses; the caller's known label then wins over the raw id.
  const label = name === id && fallbackLabel ? fallbackLabel : name;
  return <RecordChip type={marker} id={id} label={label} href={PAGES[marker](id)} />;
}

export function RestMentionChip({ marker, id, fallbackLabel }: RestMentionChipProps) {
  return (
    <ErrorBoundary fallback={<RecordChip type={marker} id={id} label={fallbackLabel || id} href={PAGES[marker](id)} />}>
      <RestLoader marker={marker} id={id} fallbackLabel={fallbackLabel} />
    </ErrorBoundary>
  );
}
