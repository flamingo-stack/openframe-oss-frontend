import { graphql, readInlineData } from 'react-relay';
import type { insightGroupRowFields_affected$key } from '@/__generated__/insightGroupRowFields_affected.graphql';
import type {
  insightGroupRowFields_insightGroup$data,
  insightGroupRowFields_insightGroup$key,
} from '@/__generated__/insightGroupRowFields_insightGroup.graphql';
import type {
  insightGroupRowFields_source$data,
  insightGroupRowFields_source$key,
} from '@/__generated__/insightGroupRowFields_source.graphql';
import type { userSummaryFields_user$key } from '@/__generated__/userSummaryFields_user.graphql';
import { DELETED_EMPLOYEE_LABEL } from '@/app/components/shared/deleted-user';
import { toUserSummary } from '@/graphql/users/user-summary-fields';
import type { IncidentUser } from '../utils/insight-row-fields';
import type { AffectedEntity } from './incident-affected-entity';

/**
 * Step 1 of the insight group ladder: what a row of the grouped Incidents list draws. The devices
 * themselves are the group's `Insight`s, listed on their own (`insights(filter: { insightGroupIds })`);
 * a row only counts them.
 *
 * `insightGroupId`, `organizationId` and `assigneeId` are the RAW ids: what the insight filter, the
 * customer route and `assignInsightGroup` take. `id` is the opaque handle `insightGroup(id:)` and the
 * group mutations take.
 */
export const insightGroupRowFieldsFragment = graphql`
  fragment insightGroupRowFields_insightGroup on InsightGroup @inline {
    id
    insightGroupId
    title
    check
    type
    severity
    status
    snoozedUntil
    acknowledgedUntil
    resolvedBySystem
    detectedAt
    lastDetectedAt
    deviceCount
    organizationId
    organization {
      id
      name
    }
    assigneeId
    assignee {
      ...userSummaryFields_user
    }
  }
`;

/**
 * What an incident affects, beside the row step: only the list's operation for `incident-affected` spreads it. A
 * backend before these fields refuses the whole document, so they are not in the row step every group query shares.
 */
export const insightGroupRowFieldsAffectedFragment = graphql`
  fragment insightGroupRowFields_affected on InsightGroup @inline {
    affectedCount
    firstAffected {
      type
      entityId
      name
    }
  }
`;

/**
 * What opened an incident, beside the row step for the same reason: only the list's and the page's operations for
 * `incident-source` spread it.
 */
export const insightGroupRowFieldsSourceFragment = graphql`
  fragment insightGroupRowFields_source on InsightGroup @inline {
    source
  }
`;

type RowData = insightGroupRowFields_insightGroup$data;

/** What opened an incident. */
export type IncidentSource = insightGroupRowFields_source$data['source'];

/** What an incident affects, as the list's Affected column shows it. */
export interface IncidentAffected {
  /** The entity of the incident's earliest finding; null for an incident with no findings. */
  first: AffectedEntity | null;
  /** Every entity it affects, resolved ones included. */
  count: number;
}

/**
 * An incident: one problem at one customer. The enum fields keep the artifact's own union, so a value
 * this build does not know still renders with its raw text instead of being dropped.
 */
export interface IncidentGroupRow {
  /** The opaque `InsightGroup.id`: the details route and every group mutation take it. */
  id: string;
  /** The raw id: what `insights(filter: { insightGroupIds })`, the audit trail and the report take. */
  insightGroupId: string;
  title: string;
  /** The catalog check key; null on groups folded before groups were keyed by check. */
  check: string | null;
  type: RowData['type'];
  severity: RowData['severity'];
  status: RowData['status'];
  snoozedUntil: string | null;
  acknowledgedUntil: string | null;
  /** The check came back clean on every device and the system resolved the incident. */
  resolvedBySystem: boolean;
  detectedAt: string;
  lastDetectedAt: string | null;
  deviceCount: number;
  /** Raw `Organization.organizationId`. */
  organizationId: string;
  organizationName: string;
  assignee: IncidentUser | null;
  /** What it affects; absent where the list did not ask for it (`incident-affected` off). */
  affected?: IncidentAffected;
  /** What opened it; absent where the list or the page did not ask for it (`incident-source` off). */
  source?: IncidentSource;
}

/** The owner by the raw `User.id` the group carries; a user the loader no longer resolves is shown as deleted. */
function toAssignee(rawId: string, ref: userSummaryFields_user$key | null | undefined): IncidentUser {
  if (!ref) return { id: rawId, name: DELETED_EMPLOYEE_LABEL, deleted: true };
  const { name, avatarUrl, deleted } = toUserSummary(ref);
  return { id: rawId, name, avatarUrl, deleted };
}

function toAffected(ref: insightGroupRowFields_affected$key): IncidentAffected {
  const node = readInlineData(insightGroupRowFieldsAffectedFragment, ref);
  const first = node.firstAffected;
  return {
    first: first ? { type: first.type, entityId: first.entityId, name: first.name ?? null } : null,
    count: node.affectedCount,
  };
}

export function toIncidentSource(ref: insightGroupRowFields_source$key): IncidentSource {
  return readInlineData(insightGroupRowFieldsSourceFragment, ref).source;
}

/** How many entities the "+N" beside the first one counts: none when the first is the only one, or there is none. */
export function moreAffectedCount(affected: IncidentAffected): number {
  return affected.first ? Math.max(affected.count - 1, 0) : 0;
}

/** The row; `affectedRef` from the list that asks for what the incident affects. */
export function toIncidentGroupRow(
  ref: insightGroupRowFields_insightGroup$key,
  affectedRef?: insightGroupRowFields_affected$key,
): IncidentGroupRow {
  const node = readInlineData(insightGroupRowFieldsFragment, ref);
  return {
    id: node.id,
    insightGroupId: node.insightGroupId,
    title: node.title,
    check: node.check ?? null,
    type: node.type,
    severity: node.severity,
    status: node.status,
    snoozedUntil: node.snoozedUntil ?? null,
    acknowledgedUntil: node.acknowledgedUntil ?? null,
    resolvedBySystem: node.resolvedBySystem,
    detectedAt: node.detectedAt,
    lastDetectedAt: node.lastDetectedAt ?? null,
    deviceCount: node.deviceCount,
    organizationId: node.organizationId,
    organizationName: node.organization?.name ?? '',
    assignee: node.assigneeId ? toAssignee(node.assigneeId, node.assignee) : null,
    ...(affectedRef && { affected: toAffected(affectedRef) }),
  };
}
