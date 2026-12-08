import { graphql, readInlineData } from 'react-relay';
import type { insightRowFields_insight$key } from '@/__generated__/insightRowFields_insight.graphql';
import type { userSummaryFields_user$key } from '@/__generated__/userSummaryFields_user.graphql';
import { DELETED_EMPLOYEE_LABEL } from '@/app/components/shared/deleted-user';
import { toUserSummary } from '@/graphql/users/user-summary-fields';

/**
 * What a row of the Incidents table draws: the finding, the machine it is about,
 * its customer, severity, status and assignee. Kept as the narrowest step on purpose —
 * `description` and `queryResult` (the osquery evidence rows) are detail-page
 * payload and can be large, so the list never selects them.
 *
 * `@inline` because the consumer is `toIncidentRow`, a plain function that
 * flattens the node into the shape the table renders — not a component.
 *
 * `machineId` / `organizationId` are the RAW ids (`Machine.machineId`,
 * `Organization.organizationId`), which is what the filter inputs and the
 * customer route take; `organization.id` is the opaque node handle.
 * `assigneeId` is the raw `User.id` — what `assignInsight` takes and what the
 * assignee picker's options carry; `assignee.id` is the node handle.
 */
const insightRowFieldsFragment = graphql`
  fragment insightRowFields_insight on Insight @inline {
    id
    insightGroupId
    title
    type
    severity
    status
    snoozedUntil
    detectedAt
    machineId
    machine {
      nickname
      hostname
      displayName
      type
    }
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

export function readInsightRowFields(ref: insightRowFields_insight$key) {
  const node = readInlineData(insightRowFieldsFragment, ref);
  return { ...node, assignee: node.assigneeId ? toIncidentUser(node.assigneeId, node.assignee) : null };
}

/** A `User` a record points at, as the page draws it. */
export interface IncidentUser {
  /** Raw `User.id` — what `assignInsight` and the note ownership check compare against. */
  id: string;
  name: string;
  avatarUrl?: string;
  /** DELETED / SELF_DELETED account, or one that no longer resolves at all. */
  deleted: boolean;
}

/**
 * `rawId` is the flat id the parent record carries (`assigneeId`, `authorId`)
 * — the `User` node's own `id` is an opaque handle, not the value the
 * mutations and the auth store speak. A null `ref` is a user the loader could
 * not resolve any more: shown as deleted rather than as an opaque id.
 */
export function toIncidentUser(rawId: string, ref: userSummaryFields_user$key | null | undefined): IncidentUser {
  if (!ref) return { id: rawId, name: DELETED_EMPLOYEE_LABEL, deleted: true };
  const { name, avatarUrl, deleted } = toUserSummary(ref);
  return { id: rawId, name, avatarUrl, deleted };
}
