'use client';

import {
  AUDIT_CHAIN_MAX_DEPTH,
  type AuditChainRow,
  auditChainInSession,
  auditChainIsCut,
  auditChainLevelKind,
  auditChainPathChild,
} from '../../audit/lib/audit-chain';
import { AuditChainBlock } from './audit-chain-block';
import { AuditChainOnlyChild } from './audit-chain-only-child';
import { AuditChainRailRow } from './audit-chain-rail-row';
import { type ChainContext, RAIL_CLASS } from './audit-chain-row-frame';
import { AuditChainTotal } from './audit-chain-total';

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
      {!cut && <AuditChainTotal path={path} />}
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

/** One event on a rail, and the level under it when it is expanded. */
function AuditChainNode({ row, depth, context }: { row: AuditChainRow; depth: number; context: ChainContext }) {
  return (
    <li className="flex flex-col">
      <AuditChainRailRow row={row} context={context} />
      {depth < AUDIT_CHAIN_MAX_DEPTH && <AuditChainLevel parent={row} depth={depth + 1} context={context} />}
    </li>
  );
}

/**
 * The children of an expanded event: one row nests down, two or more are a block. Those of a remote session's start are
 * the session's own list, not the chain's: only the one on the path, if any, is drawn.
 */
function AuditChainLevel({ parent, depth, context }: { parent: AuditChainRow; depth: number; context: ChainContext }) {
  const kind = auditChainLevelKind(parent.childCount);
  const pathChild = auditChainPathChild(context.path, parent.eventId);
  if (kind === 'none') return null;
  const inSession = auditChainInSession(context.path, parent);
  if (inSession && !pathChild) return null;
  if (kind === 'block' && !inSession) {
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
        <AuditChainOnlyChild
          parentEventId={parent.eventId}
          renderChild={row => <AuditChainNode row={row} depth={depth} context={context} />}
        />
      )}
    </ol>
  );
}
