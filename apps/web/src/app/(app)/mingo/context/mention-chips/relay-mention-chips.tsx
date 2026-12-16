'use client';

import {
  OPENFRAME_RECORD_KIND,
  OPENFRAME_RECORD_TYPE,
  type OpenFrameRecordKind,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { RecordChip } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, useState } from 'react';
/**
 * Self-fetching record-link chips for the GraphQL-resolvable entity types
 * (device, organization, kb article). Each suspends on first fetch (→ skeleton), reads from the Relay store
 * on streaming remounts (`store-or-network`, no flash), and falls back to a
 * plain id chip on error / unresolved name. A failed read is tried again on a
 * later mount, after a wait that grows with each failure (`record-chip-failures`).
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
 *   - incident              → `insights(filter: group)` first, then
 *     `insightGroup(id:)` or `insight(id:)`. A mention carries a finding id or,
 *     from Fix with Mingo, its group's id; the list answers either without an
 *     error, so a group mention never reaches `insight(id:)`, which errors on
 *     any id that is not a finding (`IncidentInner`).
 */
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { relayMentionChipsInsightGroupFindingsQuery } from '@/__generated__/relayMentionChipsInsightGroupFindingsQuery.graphql';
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
import { RecordChipBoundary } from './record-chip-boundary';
import { recordChipKey, recordChipRetry } from './record-chip-failures';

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
 *  the mention carries; the incidents route keys on the same id. Throws (not
 *  null) on a missing id → the error boundary below turns it into a plain chip. */
const INSIGHT_QUERY = graphql`
  query relayMentionChipsInsightQuery($id: ID!) {
    insight(id: $id) {
      title
    }
  }
`;

/** incident group — the group's latest finding, through a list: an id that is no
 *  group's (a finding's, or a group now empty) answers an empty list, not an error. */
const INSIGHT_GROUP_FINDINGS_QUERY = graphql`
  query relayMentionChipsInsightGroupFindingsQuery($groupId: String!) {
    insights(filter: { insightGroupIds: [$groupId] }, first: 1) {
      edges {
        node {
          id
        }
      }
    }
  }
`;

/** incident group's title — asked only once the list above has found the group,
 *  since `insightGroup(id:)` errors (not null) on an unknown id. */
const INSIGHT_GROUP_QUERY = graphql`
  query relayMentionChipsInsightGroupQuery($id: ID!) {
    insightGroup(id: $id) {
      title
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
 *  RAW id; the kb + script + schedule + incident routes key on the GLOBAL id
 *  (same id their queries take). */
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
    case OPENFRAME_RECORD_KIND.INSIGHT:
      return routes.incidents.details(globalId);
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

/** `fetchKey`: Relay's, from the chip's failure record (`record-chip-failures`); undefined until a read failed. */
type InnerProps = GraphqlMentionChipProps & { globalId: string; fetchKey: number | undefined };

function NodeInner({ kind, id, globalId, fallbackLabel, fetchKey }: InnerProps) {
  const data = useLazyLoadQuery<relayMentionChipsNodeQuery>(
    NODE_QUERY,
    { id: globalId },
    { fetchPolicy: 'store-or-network', fetchKey },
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

function KbInner({ kind, id, globalId, fallbackLabel, fetchKey }: InnerProps) {
  const data = useLazyLoadQuery<relayMentionChipsKbQuery>(
    KB_QUERY,
    { id: globalId },
    { fetchPolicy: 'store-or-network', fetchKey },
  );
  return (
    <KindChip kind={kind} id={id} globalId={globalId} label={data.knowledgeBaseItem?.name || fallbackLabel || id} />
  );
}

function ScriptInner({ kind, id, globalId, fallbackLabel, fetchKey }: InnerProps) {
  const data = useLazyLoadQuery<relayMentionChipsScriptQuery>(
    SCRIPT_QUERY,
    { id: globalId },
    { fetchPolicy: 'store-or-network', fetchKey },
  );
  return <KindChip kind={kind} id={id} globalId={globalId} label={data.script?.name || fallbackLabel || id} />;
}

function ScheduleInner({ kind, id, globalId, fallbackLabel, fetchKey }: InnerProps) {
  const data = useLazyLoadQuery<relayMentionChipsScheduleQuery>(
    SCHEDULE_QUERY,
    { id: globalId },
    { fetchPolicy: 'store-or-network', fetchKey },
  );
  return <KindChip kind={kind} id={id} globalId={globalId} label={data.scriptSchedule?.name || fallbackLabel || id} />;
}

/**
 * An incident mention carries a finding id (`Insight`) or, from Fix with Mingo, the id of the finding's group
 * (`InsightGroup`). `insight(id:)` and `insightGroup(id:)` both ERROR on an id that is not theirs (non-null in the
 * schema), so a group mention read as a finding threw into the chip's error boundary, again on every streaming
 * remount: a failed query is not stored. The group's findings list never errors, so it goes first: a finding in it
 * means a group mention (its title, opening its latest finding), an empty one a finding mention. Every read is
 * stored, so a remount draws from the store.
 */
function IncidentInner({ kind, id, globalId, fallbackLabel, fetchKey }: InnerProps) {
  const { insights } = useLazyLoadQuery<relayMentionChipsInsightGroupFindingsQuery>(
    INSIGHT_GROUP_FINDINGS_QUERY,
    { groupId: rawIdOfType('InsightGroup', id) },
    { fetchPolicy: 'store-or-network', fetchKey },
  );
  const [latestFinding] = insights.edges;
  if (latestFinding)
    return (
      <IncidentGroupChip id={id} findingId={latestFinding.node.id} fallbackLabel={fallbackLabel} fetchKey={fetchKey} />
    );
  return <InsightInner kind={kind} id={id} globalId={globalId} fallbackLabel={fallbackLabel} fetchKey={fetchKey} />;
}

function IncidentGroupChip({
  id,
  findingId,
  fallbackLabel,
  fetchKey,
}: {
  id: string;
  findingId: string;
  fallbackLabel?: string;
  fetchKey: number | undefined;
}) {
  const { insightGroup } = useLazyLoadQuery<relayMentionChipsInsightGroupQuery>(
    INSIGHT_GROUP_QUERY,
    { id: ensureGlobalIdForType('InsightGroup', id) },
    { fetchPolicy: 'store-or-network', fetchKey },
  );
  return (
    <RecordChip
      type={OPENFRAME_RECORD_TYPE.INSIGHT}
      id={id}
      label={insightGroup.title || fallbackLabel || id}
      href={routes.incidents.details(findingId)}
    />
  );
}

/** A finding mention. A finding that is gone still throws into the chip's boundary (→ `PlainIncidentChip`). */
function InsightInner({ kind, id, globalId, fallbackLabel, fetchKey }: InnerProps) {
  const data = useLazyLoadQuery<relayMentionChipsInsightQuery>(
    INSIGHT_QUERY,
    { id: globalId },
    { fetchPolicy: 'store-or-network', fetchKey },
  );
  return <KindChip kind={kind} id={id} globalId={globalId} label={data.insight.title || fallbackLabel || id} />;
}

/** An incident that cannot be opened: the mention's own label (else its id), leading to the incidents list. */
function PlainIncidentChip({ id, label }: { id: string; label: string }) {
  return <RecordChip type={OPENFRAME_RECORD_TYPE.INSIGHT} id={id} label={label} href={routes.incidents.list} />;
}

function SoftwareInner({ kind, id, globalId, fallbackLabel, fetchKey }: InnerProps) {
  const data = useLazyLoadQuery<relayMentionChipsSoftwareQuery>(
    SOFTWARE_QUERY,
    { id: globalId },
    { fetchPolicy: 'store-or-network', fetchKey },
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
  // Read once, when the chip mounts: a read that failed is tried again on a later mount, after its wait (a new
  // `fetchKey`, since Relay keeps the failed one and throws it again); while it waits the chip reads nothing.
  const key = recordChipKey(kind, id);
  const [retry] = useState(() => recordChipRetry(key));
  if (retry.waiting) return fallback;
  return (
    <RecordChipBoundary key={id} recordKey={key} fetchKey={retry.fetchKey} fallback={fallback}>
      <GraphqlMentionLoader
        kind={kind}
        id={id}
        globalId={globalId}
        fallbackLabel={fallbackLabel}
        fetchKey={retry.fetchKey}
      />
    </RecordChipBoundary>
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
