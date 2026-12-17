import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { graphql, readInlineData } from 'react-relay';
import type {
  insightGroupMemberFields_insight$data,
  insightGroupMemberFields_insight$key,
} from '@/__generated__/insightGroupMemberFields_insight.graphql';
import {
  formatThreshold,
  joinThresholds,
  NO_THRESHOLD_LABEL,
  thresholdScopeLabel,
} from '@/app/(app)/monitoring/checks/utils/check-labels';
import { InsightStatus } from '@/generated/schema-enums';
import { rawIdOf } from '@/lib/relay-id';

/**
 * One device of a grouped incident: the finding the check made on it. Read by the Affected table, the resolve
 * dialog's device list and the details panel (the device that opened the incident).
 */
export const insightGroupMemberFieldsFragment = graphql`
  fragment insightGroupMemberFields_insight on Insight @inline {
    id
    status
    cleared
    clearedAt
    joinedAt
    machineId
    machine {
      nickname
      hostname
      displayName
      type
    }
    thresholds {
      unit
      firesWhen
      value
      scopeType
      scopeName
    }
  }
`;

/**
 * A device's own state in the incident, from its finding's status and whether the check has come back clean on it.
 * The API keeps no member status of its own yet: Cleared is an open finding waiting out its clean runs.
 */
export type IncidentMemberState = 'OPEN' | 'CLEARED' | 'RESOLVED' | 'ARCHIVED';

export interface IncidentGroupMember {
  /** The opaque `Insight.id`: what `resolveInsightGroupInsights` takes. */
  id: string;
  /** The stored id. */
  insightId: string;
  status: insightGroupMemberFields_insight$data['status'];
  /** Null for a status this build does not know. */
  state: IncidentMemberState | null;
  clearedAt: string | null;
  joinedAt: string;
  /** Raw `Machine.machineId`: the device route takes it. */
  machineId: string;
  /** False when no `Machine` resolved for `machineId` (a retired device): nothing to link to. */
  hasDevice: boolean;
  deviceName: string;
  deviceType: string | null;
  /** "Below 10%", "On / off"; null for a finding recorded before thresholds were kept. */
  threshold: string | null;
  /** Where that threshold was set: "Tag · kiosk", "Default · all devices". */
  appliesTo: string | null;
}

function memberState(status: string, cleared: boolean): IncidentMemberState | null {
  switch (status) {
    case InsightStatus.NEW:
    case InsightStatus.ACKNOWLEDGED:
    case InsightStatus.SNOOZED:
      return cleared ? 'CLEARED' : 'OPEN';
    case InsightStatus.RESOLVED:
      return 'RESOLVED';
    case InsightStatus.ARCHIVED:
      return 'ARCHIVED';
    default:
      return null;
  }
}

export function isOpenMember(member: Pick<IncidentGroupMember, 'state'>): boolean {
  return member.state === 'OPEN' || member.state === 'CLEARED';
}

type Thresholds = insightGroupMemberFields_insight$data['thresholds'];

/** The threshold a finding was measured against and where it was set; nulls for one recorded before they were kept. */
export function thresholdOf(thresholds: Thresholds): { threshold: string | null; appliesTo: string | null } {
  if (!thresholds) return { threshold: null, appliesTo: null };
  if (thresholds.length === 0) return { threshold: NO_THRESHOLD_LABEL, appliesTo: null };
  // Every parameter of a check is resolved at its own scope; the usual case is one.
  const scopes = [...new Set(thresholds.map(item => thresholdScopeLabel(item.scopeType, item.scopeName ?? null)))];
  return {
    threshold: joinThresholds(
      thresholds.map(item => formatThreshold(item.value, item.unit ?? null, item.firesWhen ?? null)),
    ),
    appliesTo: scopes.join(', '),
  };
}

export function toIncidentGroupMember(ref: insightGroupMemberFields_insight$key): IncidentGroupMember {
  const node = readInlineData(insightGroupMemberFieldsFragment, ref);
  return {
    id: node.id,
    insightId: rawIdOf(node.id),
    status: node.status,
    state: memberState(node.status, node.cleared),
    clearedAt: node.clearedAt ?? null,
    joinedAt: node.joinedAt,
    machineId: node.machineId,
    hasDevice: node.machine !== null && node.machine !== undefined,
    deviceName:
      getDeviceName({
        nickname: node.machine?.nickname,
        hostname: node.machine?.hostname,
        displayName: node.machine?.displayName,
      }) || node.machineId,
    deviceType: node.machine?.type ?? null,
    ...thresholdOf(node.thresholds),
  };
}
