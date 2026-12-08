'use client';

import { LoadingSuspense, TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { auditChainAncestorQuery as AncestorQueryType } from '@/__generated__/auditChainAncestorQuery.graphql';
import type { auditChainRootQuery as RootQueryType } from '@/__generated__/auditChainRootQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared/content-error-boundary';
import { SectionLoadError } from '@/app/components/shared/section-load-error';
import { loadErrorProps } from '@/lib/query-state';
import { type AuditChainRow, auditChainPath, nextAuditAncestorRead } from '../../audit/lib/audit-chain';
import { readAuditChainDetails, readAuditChainEvent } from './audit-chain-fields';
import { AuditChainTree } from './audit-chain-tree';
import { AuditEventReadError, auditEventReadMissing } from './audit-event-read';

/**
 * The chain block of the event page (plan decision 16). It reads on its own, inside its own error boundary: its level
 * rows ask for `direction: ASC`, which a backend before oss-lib #3387 rejects (tenant QA on 7.4.4), and that must cost
 * the chain only, never the page. The levels above the open event are read one parent at a time (there is no
 * `ancestors` field, BE 7 Dec), without a view event each (decided 8 Dec, `nextAuditAncestorRead`).
 */

/**
 * An ancestor below the root, found among the chain's events by its id (`search` matches the event with exactly that
 * id). A list narrowed to one chain writes no view event (oss-lib `AuditEventDataFetcher.isPartOfAnotherPage`).
 */
const auditChainAncestorQuery = graphql`
  query auditChainAncestorQuery($rootEventId: ID!, $id: String!) {
    auditEvents(filter: { rootEventId: $rootEventId }, search: $id, first: 5) {
      edges {
        node {
          ...auditChainFields_event
        }
      }
    }
  }
`;

/**
 * The chain's root, which the chain filter leaves out: one `auditEvent` read, the one view event the walk writes. No
 * event: an error with its code (oss-lib #3358), caught; null before it.
 */
const auditChainRootQuery = graphql`
  query auditChainRootQuery($id: ID!) {
    auditEvent(id: $id) @catch(to: RESULT) {
      ...auditChainFields_details
    }
  }
`;

const CHAIN_ERROR_MESSAGE = "Couldn't load the chain.";
/** A typical chain while it is read: message → approval requested → approval granted → run (brief 5.4). */
const AUDIT_CHAIN_SKELETON_LINES = 4;

interface AuditChainSectionProps {
  /** The open event, as a chain row. */
  open: AuditChainRow;
}

/** The Chain section: left out for an event in no chain (no parent, no children). */
export function AuditChainSection({ open }: AuditChainSectionProps) {
  if (!open.parentEventId && open.childCount === 0) return null;
  return (
    <section aria-label="Chain" className="flex w-full flex-col gap-3" data-loading-optional>
      <h3 className="text-ods-text-secondary text-h5">Chain</h3>
      <div className="w-full rounded-[6px] border border-ods-border bg-ods-card p-[var(--spacing-system-s)] content-md:p-[var(--spacing-system-m)]">
        <ContentErrorBoundary
          label="AuditChain"
          resetKey={open.eventId}
          // Quiet, inside the block: the rest of the page stays as it is.
          fallback={(retry, { isOffline }) => (
            <SectionLoadError {...loadErrorProps(isOffline, CHAIN_ERROR_MESSAGE, retry)} />
          )}
        >
          <AuditChain open={open} />
        </ContentErrorBoundary>
      </div>
    </section>
  );
}

function AuditChain({ open }: AuditChainSectionProps) {
  return (
    <LoadingSuspense label="Loading the chain">
      <AuditChainReader open={open} />
    </LoadingSuspense>
  );
}

/** In a loading scope (its boundary's fallback) it draws the chain's lines and reads nothing. */
function AuditChainReader({ open }: AuditChainSectionProps) {
  if (useLoadingScope()) {
    return (
      <div className="flex flex-col gap-[var(--spacing-system-s)]">
        <TextLineSkeleton type="h6" className="w-64 max-w-full" />
        <TextLineSkeleton type="h4" lines={AUDIT_CHAIN_SKELETON_LINES} />
      </div>
    );
  }
  return <AuditChainWalk open={open} ancestors={[]} />;
}

/** Up the chain: the next parent is read, until the root (or an ancestor that cannot be read). */
function AuditChainWalk({ open, ancestors }: AuditChainWalkProps) {
  const next = nextAuditAncestorRead(open, ancestors);
  switch (next.kind) {
    case 'member':
      return <AuditChainAncestor id={next.id} rootEventId={next.rootEventId} open={open} ancestors={ancestors} />;
    case 'root':
      return <AuditChainRoot id={next.id} open={open} ancestors={ancestors} />;
    case 'unreachable':
      // A parent with no root to search under: drawn from what was read, with no line.
      return <AuditChainStop open={open} ancestors={ancestors} quiet />;
    default:
      return <AuditChainStop open={open} ancestors={ancestors} />;
  }
}

interface AuditChainWalkProps {
  open: AuditChainRow;
  /** The ancestors read so far, nearest first. */
  ancestors: AuditChainRow[];
}

/** The walk is over: the chain drawn from the earliest event read (`quiet`: no archive line if that one has a parent). */
function AuditChainStop({ open, ancestors, quiet = false }: AuditChainWalkProps & { quiet?: boolean }) {
  return (
    <AuditChainTree
      path={auditChainPath(open, ancestors)}
      openId={open.eventId}
      reference={open.occurredAt}
      quiet={quiet}
    />
  );
}

function AuditChainAncestor({ id, rootEventId, ...walk }: AuditChainWalkProps & { id: string; rootEventId: string }) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<AncestorQueryType>(
    auditChainAncestorQuery,
    { rootEventId, id },
    { fetchPolicy: 'store-or-network', fetchKey: retryKey },
  );
  const parent = data.auditEvents.edges.map(edge => readAuditChainEvent(edge.node)).find(row => row.eventId === id);
  // Not among the chain's last 92 days: past them (or gone), drawn under the archive line.
  if (!parent) return <AuditChainStop {...walk} />;
  return <AuditChainWalk open={walk.open} ancestors={[...walk.ancestors, parent]} />;
}

function AuditChainRoot({ id, ...walk }: AuditChainWalkProps & { id: string }) {
  const retryKey = useRetryKey();
  const { auditEvent } = useLazyLoadQuery<RootQueryType>(
    auditChainRootQuery,
    { id },
    { fetchPolicy: 'store-or-network', fetchKey: retryKey },
  );
  if (!auditEvent.ok) {
    const missing = auditEventReadMissing(auditEvent.errors);
    // Any other error is a failed read: the chain's boundary draws it, with its Retry.
    if (!missing) throw new AuditEventReadError(auditEvent.errors);
    // Past the 92 days: under the archive line. Unknown (a root id that leads nowhere): no line.
    return <AuditChainStop {...walk} quiet={missing === 'not-found'} />;
  }
  // Null (a backend before oss-lib #3358): past the 92 days or gone, read as the archive.
  if (!auditEvent.value) return <AuditChainStop {...walk} />;
  return <AuditChainWalk open={walk.open} ancestors={[...walk.ancestors, readAuditChainDetails(auditEvent.value)]} />;
}
