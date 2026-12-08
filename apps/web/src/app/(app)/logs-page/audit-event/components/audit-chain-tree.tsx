'use client';

import { graphql, useLazyLoadQuery } from 'react-relay';
import type { auditChainTreeOnlyChildQuery as OnlyChildQueryType } from '@/__generated__/auditChainTreeOnlyChildQuery.graphql';
import type { auditChainTreeTotalQuery as TotalQueryType } from '@/__generated__/auditChainTreeTotalQuery.graphql';
import { useRetryKey } from '@/app/components/shared/content-error-boundary';
import {
  AUDIT_CHAIN_MAX_DEPTH,
  type AuditChainRow,
  auditChainCaption,
  auditChainIsCut,
  auditChainLevelKind,
  auditChainPathChild,
} from '../../audit/lib/audit-chain';
import { AuditChainBlock } from './audit-chain-block';
import { readAuditChainEvent } from './audit-chain-fields';
import { AuditChainRailRow, type ChainContext, RAIL_CLASS } from './audit-chain-rows';

/** How many events the chain's root started, at any depth (the caption). A facet read: it writes no view event. */
const auditChainTreeTotalQuery = graphql`
  query auditChainTreeTotalQuery($rootEventId: ID!) {
    auditEventFilters(filter: { rootEventId: $rootEventId }) {
      filteredCount
    }
  }
`;

/** The one child of an event below the path (its level nests straight down). */
const auditChainTreeOnlyChildQuery = graphql`
  query auditChainTreeOnlyChildQuery($parentEventId: ID!) {
    auditEvents(filter: { parentEventId: $parentEventId }, direction: ASC, first: 1) {
      edges {
        node {
          ...auditChainFields_event
        }
      }
    }
  }
`;

/**
 * The chain from its top: the caption, then the top row with every level under it. A chain whose top still has a
 * parent was cut: the archive line, or nothing when `quiet` (the parent is unknown, not archived).
 */
export function AuditChainTree({
  path,
  openId,
  reference,
  quiet = false,
}: {
  path: AuditChainRow[];
  openId: string;
  reference: string;
  quiet?: boolean;
}) {
  const top = path[0];
  const cut = auditChainIsCut(path);
  const context: ChainContext = { openId, reference, path };
  return (
    <div className="flex flex-col gap-[var(--spacing-system-s)]">
      {!cut && <AuditChainTotal rootEventId={top.eventId} />}
      {cut && !quiet && (
        <p className="text-ods-text-secondary text-h6">
          Earlier events of this chain are older than 92 days and are in the archive.
        </p>
      )}
      <ol className="flex flex-col">
        <AuditChainNode row={top} depth={0} context={context} />
      </ol>
    </div>
  );
}

/** The caption of a chain drawn from its root: how many events the root started. */
function AuditChainTotal({ rootEventId }: { rootEventId: string }) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<TotalQueryType>(
    auditChainTreeTotalQuery,
    { rootEventId },
    { fetchPolicy: 'store-or-network', fetchKey: retryKey },
  );
  return <p className="text-ods-text-secondary text-h6">{auditChainCaption(data.auditEventFilters.filteredCount)}</p>;
}

/** One event on a rail, and the level under it when it is expanded. */
function AuditChainNode({ row, depth, context }: { row: AuditChainRow; depth: number; context: ChainContext }) {
  return (
    <li className="flex flex-col">
      <AuditChainRailRow row={row} context={context} />
      {depth < AUDIT_CHAIN_MAX_DEPTH && <AuditChainLevel parent={row} depth={depth + 1} context={context} />}
    </li>
  );
}

/** The children of an expanded event: one row nests down, two or more are a block. */
function AuditChainLevel({ parent, depth, context }: { parent: AuditChainRow; depth: number; context: ChainContext }) {
  const kind = auditChainLevelKind(parent.childCount);
  const pathChild = auditChainPathChild(context.path, parent.eventId);
  if (kind === 'none') return null;
  if (kind === 'block') {
    return (
      <div className={RAIL_CLASS}>
        <AuditChainBlock
          parent={parent}
          pathRow={pathChild}
          context={context}
          pathLevel={row =>
            depth < AUDIT_CHAIN_MAX_DEPTH && <AuditChainLevel parent={row} depth={depth + 1} context={context} />
          }
        />
      </div>
    );
  }
  return (
    <ol className={RAIL_CLASS}>
      {/* The one child on the path is known already; one below the path is read. */}
      {pathChild ? (
        <AuditChainNode row={pathChild} depth={depth} context={context} />
      ) : (
        <AuditChainOnlyChild parentEventId={parent.eventId} depth={depth} context={context} />
      )}
    </ol>
  );
}

function AuditChainOnlyChild({
  parentEventId,
  depth,
  context,
}: {
  parentEventId: string;
  depth: number;
  context: ChainContext;
}) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<OnlyChildQueryType>(
    auditChainTreeOnlyChildQuery,
    { parentEventId },
    { fetchPolicy: 'store-or-network', fetchKey: retryKey },
  );
  const node = data.auditEvents.edges[0]?.node;
  // The count said one, the read found none (it left the 92 days in between): nothing to draw.
  if (!node) return null;
  return <AuditChainNode row={readAuditChainEvent(node)} depth={depth} context={context} />;
}
