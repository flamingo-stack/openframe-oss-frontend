'use client';

import {
  OPENFRAME_RECORD_KIND,
  OPENFRAME_RECORD_TYPE,
  type OpenFrameRecordKind,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { RecordChip } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { ErrorBoundary, getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, use } from 'react';
/**
 * Self-fetching record-link chips for the GraphQL-resolvable entity types
 * (device, organization, kb article). Each suspends on first fetch (→ skeleton), reads from the Relay store
 * on streaming remounts (`store-or-network`, no flash), and falls back to a
 * plain id chip on error / unresolved name.
 *
 * id semantics (TEMPORARY HACK — see `CONTEXT_RELAY_TYPENAME` in context-types):
 * mentions AND context items carry the RAW db id (machineId / organizationId /
 * kb id), never the Relay global id. Relay's store is keyed by GLOBAL id, so we
 * re-encode the raw id to `base64("<Typename>:<rawId>")` (via `@/lib/relay-id`)
 * before fetching. Drop this once the backend speaks global ids end-to-end.
 *
 * Three fetch paths, because the backend `node(id:)` resolver only knows the
 * types in its `NodeType` enum:
 *   - device, organization, user → `node(id:)` (Machine / Organization / User
 *     ARE in the enum). Detail-page href uses the RAW id (the route segment those
 *     pages expect).
 *   - kb article + folder   → `knowledgeBaseItem(id:)` (KnowledgeBaseItem is NOT
 *     in `NodeType` → `node(id:)` throws "Unknown Node type"). This query takes a
 *     GLOBAL id (server decodes it), and the KB detail + folder routes ALSO key on
 *     the global id — so both the fetch AND the href use `globalId`, not the raw id.
 *   - script                → `script(id:)` (dedicated query, takes a GLOBAL id;
 *     the `/scripts/details/<globalId>` route ALSO keys on the global id) —
 *     so, like kb, both the fetch AND the href use `globalId`.
 *   - script schedule       → `scriptSchedule(id:)` (same deal as script: a
 *     dedicated query on a GLOBAL id, and the `/scripts/schedules/details`
 *     route keys on the global id too).
 *   - software              → `software(id:)` on the inventory's OWN id — not a
 *     global id, so nothing is re-encoded; the `/software/details` route takes
 *     the same id.
 *   - incident              → `insight(id:)`, then `insightGroup(id:)`, both
 *     erroring (not null) on an unknown id. A mention carries a finding id or a
 *     group id (Fix with Mingo sends the group's), and checks re-create findings,
 *     so a miss is routine: the lookup reads it as "try the next one", ending in
 *     a plain chip, never a throw, once per id (`lookUpIncident`).
 */
import { fetchQuery, graphql, useLazyLoadQuery, useRelayEnvironment } from 'react-relay';
import type { IEnvironment } from 'relay-runtime';
import type { relayMentionChipsInsightGroupQuery } from '@/__generated__/relayMentionChipsInsightGroupQuery.graphql';
import type { relayMentionChipsInsightQuery } from '@/__generated__/relayMentionChipsInsightQuery.graphql';
import type { relayMentionChipsKbQuery } from '@/__generated__/relayMentionChipsKbQuery.graphql';
import type { relayMentionChipsNodeQuery } from '@/__generated__/relayMentionChipsNodeQuery.graphql';
import type { relayMentionChipsScheduleQuery } from '@/__generated__/relayMentionChipsScheduleQuery.graphql';
import type { relayMentionChipsScriptQuery } from '@/__generated__/relayMentionChipsScriptQuery.graphql';
import type { relayMentionChipsSoftwareQuery } from '@/__generated__/relayMentionChipsSoftwareQuery.graphql';
import { toUserSummary } from '@/graphql/users/user-summary-fields';
import { ensureGlobalIdForType, rawIdOfType } from '@/lib/relay-id';
import { routes } from '@/lib/routes';
import { CONTEXT_RELAY_TYPENAME } from '../context-types';

interface GraphqlMentionChipProps {
  /** GraphQL-resolvable kind — DEVICE | ORGANIZATION | USER | KB_ARTICLE | KB_FOLDER |
   *  SCRIPT | SCHEDULED_SCRIPT | INSIGHT | SOFTWARE. */
  kind: OpenFrameRecordKind;
  /** RAW db id (machineId / organizationId / kb id / script id / schedule id /
   *  software id). */
  id: string;
  /** Known display name (e.g. a context item's picked label). Shown instead of
   *  the bare `id` when the live fetch can't resolve a name. */
  fallbackLabel?: string;
}

/** device, organization and user — all in the backend `NodeType` enum.
 *  The Machine selection is exactly what `getDeviceName` reads, so a chip shows
 *  the same name as the device page (nickname → displayName → hostname). */
const NODE_QUERY = graphql`
  query relayMentionChipsNodeQuery($id: ID!) {
    node(id: $id) {
      __typename
      ... on Machine {
        hostname
        displayName
        nickname
      }
      ... on Organization {
        name
      }
      ... on User {
        ...userSummaryFields_user
      }
    }
  }
`;

/** kb article or folder — NOT in `NodeType`, so it can't go through `node(id:)`. */
const KB_QUERY = graphql`
  query relayMentionChipsKbQuery($id: ID!) {
    knowledgeBaseItem(id: $id) {
      name
    }
  }
`;

/** script — dedicated `script(id:)` query (takes a GLOBAL id, server decodes). */
const SCRIPT_QUERY = graphql`
  query relayMentionChipsScriptQuery($id: ID!) {
    script(id: $id) {
      name
    }
  }
`;

/** script schedule — dedicated `scriptSchedule(id:)` query (GLOBAL id, server
 *  decodes). Throws (not null) on a missing/foreign-tenant id → the error
 *  boundary below turns it into a plain id chip. */
const SCHEDULE_QUERY = graphql`
  query relayMentionChipsScheduleQuery($id: ID!) {
    scriptSchedule(id: $id) {
      name
    }
  }
`;

/** incident — `insight(id:)` takes `Insight.id`, which is already the opaque id
 *  the mention carries; the incidents route keys on the same id. Errors (not
 *  null) on a missing id, which `lookUpIncident` reads as "not this one". */
const INSIGHT_QUERY = graphql`
  query relayMentionChipsInsightQuery($id: ID!) {
    insight(id: $id) {
      title
    }
  }
`;

const INSIGHT_GROUP_QUERY = graphql`
  query relayMentionChipsInsightGroupQuery($id: ID!, $groupId: String!) {
    insightGroup(id: $id) {
      id
      title
    }
    insights(filter: { insightGroupIds: [$groupId] }, first: 1) {
      edges {
        node {
          id
        }
      }
    }
  }
`;

/** software — `software(id:)` takes the inventory id the mention carries; null
 *  (not a throw) for an unknown one, which the fallback label covers. */
const SOFTWARE_QUERY = graphql`
  query relayMentionChipsSoftwareQuery($id: ID!) {
    software(id: $id) {
      name
    }
  }
`;

/** Detail-page URL for a resolved entity. Device/org/software routes key on the
 *  RAW id; the kb + script + schedule routes key on the GLOBAL id (same id their
 *  queries take). An incident's page comes from its lookup (`lookUpIncident`). */
function hrefFor(kind: OpenFrameRecordKind, rawId: string, globalId: string): string | null {
  switch (kind) {
    case OPENFRAME_RECORD_KIND.DEVICE:
      return routes.devices.details(rawId);
    case OPENFRAME_RECORD_KIND.ORGANIZATION:
      return routes.customers.details(rawId);
    case OPENFRAME_RECORD_KIND.SOFTWARE:
      return routes.software.details(rawId);
    case OPENFRAME_RECORD_KIND.USER:
      return routes.settings.employeeDetails(rawId);
    case OPENFRAME_RECORD_KIND.KB_ARTICLE:
      return routes.knowledgeBase.details(globalId);
    case OPENFRAME_RECORD_KIND.KB_FOLDER:
      return routes.knowledgeBase.folder(globalId);
    case OPENFRAME_RECORD_KIND.SCRIPT:
      return routes.scripts.details(globalId);
    case OPENFRAME_RECORD_KIND.SCHEDULED_SCRIPT:
      return routes.scripts.schedules.details(globalId);
    default:
      return null;
  }
}

/** The chip of one record of `kind`: the lib's `RecordChip`, opening the record on this app's own page for it. */
function KindChip({
  kind,
  id,
  globalId,
  label,
}: {
  kind: OpenFrameRecordKind;
  id: string;
  globalId: string;
  label: string;
}) {
  return <RecordChip type={OPENFRAME_RECORD_TYPE[kind]} id={id} label={label} href={hrefFor(kind, id, globalId)} />;
}

type InnerProps = GraphqlMentionChipProps & { globalId: string };

function NodeInner({ kind, id, globalId, fallbackLabel }: InnerProps) {
  const data = useLazyLoadQuery<relayMentionChipsNodeQuery>(
    NODE_QUERY,
    { id: globalId },
    { fetchPolicy: 'store-or-network' },
  );
  const node = data.node;
  let label = fallbackLabel || id;
  if (node) {
    switch (node.__typename) {
      case 'Machine':
        // Same helper the device page/list use — a device with a user-set
        // nickname must not read as its hostname here and as the nickname there.
        label = getDeviceName(node) || label;
        break;
      case 'Organization':
        label = node.name || label;
        break;
      case 'User':
        label = toUserSummary(node).name || label;
        break;
    }
  }
  return <KindChip kind={kind} id={id} globalId={globalId} label={label} />;
}

function KbInner({ kind, id, globalId, fallbackLabel }: InnerProps) {
  const data = useLazyLoadQuery<relayMentionChipsKbQuery>(
    KB_QUERY,
    { id: globalId },
    { fetchPolicy: 'store-or-network' },
  );
  return (
    <KindChip kind={kind} id={id} globalId={globalId} label={data.knowledgeBaseItem?.name || fallbackLabel || id} />
  );
}

function ScriptInner({ kind, id, globalId, fallbackLabel }: InnerProps) {
  const data = useLazyLoadQuery<relayMentionChipsScriptQuery>(
    SCRIPT_QUERY,
    { id: globalId },
    { fetchPolicy: 'store-or-network' },
  );
  return <KindChip kind={kind} id={id} globalId={globalId} label={data.script?.name || fallbackLabel || id} />;
}

function ScheduleInner({ kind, id, globalId, fallbackLabel }: InnerProps) {
  const data = useLazyLoadQuery<relayMentionChipsScheduleQuery>(
    SCHEDULE_QUERY,
    { id: globalId },
    { fetchPolicy: 'store-or-network' },
  );
  return <KindChip kind={kind} id={id} globalId={globalId} label={data.scriptSchedule?.name || fallbackLabel || id} />;
}

/** An incident mention resolved: its title and the page it opens. */
interface IncidentMention {
  title: string;
  href: string;
}

const STORE_OR_NETWORK = { fetchPolicy: 'store-or-network' } as const;

/**
 * An incident mention's id is a finding (`Insight`) or a group of findings (`InsightGroup`; Fix with Mingo sends the
 * group's), and a finding may be gone by the time the message is read: the checks re-create them. Both queries ERROR
 * on an unknown id (non-null in the schema), and a failed query is not stored, so reading them with
 * `useLazyLoadQuery` threw into the chip's error boundary for every group mention, again on every streaming remount.
 * This lookup asks the finding, then the group, settles on `null` when neither exists, and never rejects.
 */
async function resolveIncident(environment: IEnvironment, id: string, globalId: string) {
  const finding = await fetchQuery<relayMentionChipsInsightQuery>(
    environment,
    INSIGHT_QUERY,
    { id: globalId },
    STORE_OR_NETWORK,
  )
    .toPromise()
    .catch(() => undefined);
  if (finding) return { title: finding.insight.title, href: routes.incidents.details(globalId) };
  const group = await fetchQuery<relayMentionChipsInsightGroupQuery>(
    environment,
    INSIGHT_GROUP_QUERY,
    { id: ensureGlobalIdForType('InsightGroup', id), groupId: rawIdOfType('InsightGroup', id) },
    STORE_OR_NETWORK,
  )
    .toPromise()
    .catch(() => undefined);
  if (!group) return null;
  const [latestFinding] = group.insights.edges;
  return {
    title: group.insightGroup.title,
    href: latestFinding ? routes.incidents.details(latestFinding.node.id) : routes.incidents.list,
  };
}

/** One lookup per incident id for the page's life: `use()` needs the same promise on every render, and a chip
 *  remounted mid-stream must not ask again for an incident that is gone. Keyed by environment, as the store is. */
const incidentLookups = new WeakMap<IEnvironment, Map<string, Promise<IncidentMention | null>>>();

function lookUpIncident(environment: IEnvironment, id: string, globalId: string) {
  let lookups = incidentLookups.get(environment);
  if (!lookups) {
    lookups = new Map();
    incidentLookups.set(environment, lookups);
  }
  let lookup = lookups.get(id);
  if (!lookup) {
    lookup = resolveIncident(environment, id, globalId);
    lookups.set(id, lookup);
  }
  return lookup;
}

/** An incident that cannot be opened: the mention's own label (else its id), leading to the incidents list. */
function PlainIncidentChip({ id, label }: { id: string; label: string }) {
  return <RecordChip type={OPENFRAME_RECORD_TYPE.INSIGHT} id={id} label={label} href={routes.incidents.list} />;
}

function IncidentInner({ id, globalId, fallbackLabel }: InnerProps) {
  const environment = useRelayEnvironment();
  const incident = use(lookUpIncident(environment, id, globalId));
  if (!incident) return <PlainIncidentChip id={id} label={fallbackLabel || id} />;
  return (
    <RecordChip
      type={OPENFRAME_RECORD_TYPE.INSIGHT}
      id={id}
      label={incident.title || fallbackLabel || id}
      href={incident.href}
    />
  );
}

function SoftwareInner({ kind, id, globalId, fallbackLabel }: InnerProps) {
  const data = useLazyLoadQuery<relayMentionChipsSoftwareQuery>(
    SOFTWARE_QUERY,
    { id: globalId },
    { fetchPolicy: 'store-or-network' },
  );
  return <KindChip kind={kind} id={id} globalId={globalId} label={data.software?.name || fallbackLabel || id} />;
}

function innerFor(kind: OpenFrameRecordKind): (p: InnerProps) => ReactNode {
  switch (kind) {
    case OPENFRAME_RECORD_KIND.KB_ARTICLE:
    case OPENFRAME_RECORD_KIND.KB_FOLDER:
      return KbInner;
    case OPENFRAME_RECORD_KIND.SCRIPT:
      return ScriptInner;
    case OPENFRAME_RECORD_KIND.SCHEDULED_SCRIPT:
      return ScheduleInner;
    case OPENFRAME_RECORD_KIND.INSIGHT:
      return IncidentInner;
    case OPENFRAME_RECORD_KIND.SOFTWARE:
      return SoftwareInner;
    default:
      return NodeInner;
  }
}

export function GraphqlMentionChip({ kind, id, fallbackLabel }: GraphqlMentionChipProps) {
  const typename = CONTEXT_RELAY_TYPENAME[kind];
  // `id` may be a RAW db id (context item) OR an already-global id (an inline
  // `record://kb/<globalId>` link, since KB's idHint == the node id). `ensure…`
  // encodes the former and passes the latter through unchanged — no double-encode.
  // `toGlobalId` emits the backend's unpadded form, so this global id is URL-safe
  // for the kb/script detail hrefs (`/scripts/details/<globalId>`). A kind with
  // no typename (software) is one whose stored id already IS what its query
  // takes, so it goes through as is.
  const globalId = typename ? ensureGlobalIdForType(typename, id) : id;
  const fallback =
    kind === OPENFRAME_RECORD_KIND.INSIGHT ? (
      <PlainIncidentChip id={id} label={fallbackLabel || id} />
    ) : (
      <KindChip kind={kind} id={id} globalId={globalId} label={fallbackLabel || id} />
    );
  return (
    <ErrorBoundary key={id} fallback={fallback}>
      <GraphqlMentionLoader kind={kind} id={id} globalId={globalId} fallbackLabel={fallbackLabel} />
    </ErrorBoundary>
  );
}

/**
 * The chip's boundary: while its entity is fetched, the reader draws the chip itself (no label yet) in a loading
 * scope, where the `Tag` draws its own skeleton in the chip's box. Inline (a `span` with no box of its own: the chip
 * lives inside a `<p>`), and with no status of its own: a message can hold several chips loading at once, and a
 * "loading" read out mid-sentence for each would bury the message itself.
 */
function GraphqlMentionLoader(props: InnerProps) {
  return (
    <LoadingSuspense as="span" className="contents" status={false}>
      <GraphqlMentionReader {...props} />
    </LoadingSuspense>
  );
}

function GraphqlMentionReader(props: InnerProps) {
  // In a loading scope it draws the chip with no label and runs no read.
  if (useLoadingScope()) return <RecordChip type={OPENFRAME_RECORD_TYPE[props.kind]} id={props.id} label="" loading />;
  const Inner = innerFor(props.kind);
  return <Inner {...props} />;
}
