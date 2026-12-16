'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  BellSnoozeIcon,
  CheckCircleIcon,
  ClockIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ComponentType } from 'react';
import { ContentErrorBoundary } from '@/app/components/shared';
import { InsightStatus } from '@/generated/schema-enums';
import { formatDateTime } from '@/lib/format-date';
import { isOpenGroupStatus } from './incident-group-transitions';
import type { IncidentGroup } from './insight-group-fields';
import { useIncidentGroup } from './use-incident-group';
import { useOpenIncidentMembers } from './use-open-incident-members';

interface StateLine {
  icon: ComponentType<{ className?: string }>;
  tone: 'neutral' | 'success';
  text: string;
  detail: string;
}

/** What the incident's status alone says; null when it says nothing beyond the status tag. */
export function statusLine(group: IncidentGroup): StateLine | null {
  if (group.status === InsightStatus.SNOOZED && group.snoozedUntil) {
    return {
      icon: BellSnoozeIcon,
      tone: 'neutral',
      text: `Snoozed until ${formatDateTime(group.snoozedUntil)}`,
      detail: 'It comes back as New then if the problem is still there.',
    };
  }
  if (group.status === InsightStatus.ACKNOWLEDGED) {
    const by = group.acknowledgedByName ? ` by ${group.acknowledgedByName}` : '';
    const at = group.acknowledgedAt ? ` at ${formatDateTime(group.acknowledgedAt)}` : '';
    return {
      icon: ClockIcon,
      tone: 'neutral',
      text: `Acknowledged${by}${at}`,
      detail: group.acknowledgedUntil
        ? `It returns to New at ${formatDateTime(group.acknowledgedUntil)} if it is not resolved by then.`
        : 'An acknowledgement of this severity does not run out.',
    };
  }
  if (group.status === InsightStatus.RESOLVED && group.resolvedBySystem) {
    return {
      icon: CheckCircleIcon,
      tone: 'success',
      text: group.autoResolvedAt
        ? `Resolved by OpenFrame · ${formatDateTime(group.autoResolvedAt)}`
        : 'Resolved by OpenFrame',
      detail: 'The check came back clean on every device.',
    };
  }
  return null;
}

const CLEARED_LINE: StateLine = {
  icon: CheckCircleIcon,
  tone: 'success',
  text: 'Cleared on every device · resolves if it stays clear',
  detail:
    'OpenFrame waits for a few clean runs in a row before it closes the incident, so a problem that flickers does not close and reopen.',
};

interface IncidentGroupStateLineProps {
  groupId: string;
}

/**
 * The line under the incident's summary that says where it stands: acknowledged by whom and until when, snoozed
 * until, cleared on every device and about to resolve, or resolved by OpenFrame. Nothing when the status says it
 * all. Cleared is read from the open devices: an incident is cleared when the check is clean on each of them.
 * Optional on the page: nothing is drawn while it is read, and a failed read draws nothing either.
 */
export function IncidentGroupStateLine(props: IncidentGroupStateLineProps) {
  return (
    <ContentErrorBoundary fallback={() => null} resetKey={props.groupId}>
      <IncidentGroupStateLineBoundary {...props} />
    </ContentErrorBoundary>
  );
}

function IncidentGroupStateLineBoundary(props: IncidentGroupStateLineProps) {
  return (
    <LoadingSuspense className="contents" status={false}>
      <IncidentGroupStateLineReader {...props} />
    </LoadingSuspense>
  );
}

function IncidentGroupStateLineReader(props: IncidentGroupStateLineProps) {
  // Optional: the line takes no room until the incident says it has one.
  if (useLoadingScope()) return null;
  return <IncidentGroupStateLineQuery {...props} />;
}

function IncidentGroupStateLineQuery({ groupId }: IncidentGroupStateLineProps) {
  const group = useIncidentGroup(groupId);
  const open = isOpenGroupStatus(group.status);
  if (!open) return <StateLineView line={statusLine(group)} />;
  return <OpenIncidentStateLine group={group} />;
}

function OpenIncidentStateLine({ group }: { group: IncidentGroup }) {
  const { members, truncated } = useOpenIncidentMembers(group.insightGroupId);
  const cleared = !truncated && members.length > 0 && members.every(member => member.state === 'CLEARED');
  return <StateLineView line={cleared ? CLEARED_LINE : statusLine(group)} />;
}

function StateLineView({ line }: { line: StateLine | null }) {
  if (!line) return null;
  const Icon = line.icon;
  return (
    <div
      role="status"
      data-loading-optional
      className="flex items-start gap-[var(--spacing-system-s)] rounded-md border border-ods-border bg-ods-card px-[var(--spacing-system-m)] py-[var(--spacing-system-s)]"
    >
      <Icon
        className={cn(
          'mt-[2px] size-5 shrink-0',
          line.tone === 'success' ? 'text-ods-success' : 'text-ods-text-secondary',
        )}
      />
      <div className="flex min-w-0 flex-col gap-[var(--spacing-system-xxs)]">
        <p className="text-ods-text-primary text-h4">{line.text}</p>
        <p className="text-ods-text-secondary text-h6">{line.detail}</p>
      </div>
    </div>
  );
}
