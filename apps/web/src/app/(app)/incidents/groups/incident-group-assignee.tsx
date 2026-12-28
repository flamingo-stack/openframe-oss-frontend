'use client';

import {
  AssigneeDropdown,
  unmetRequirement,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { incidentGroupAssigneeAssignMutation as AssignMutation } from '@/__generated__/incidentGroupAssigneeAssignMutation.graphql';
import type { incidentGroupAssigneeUnassignMutation as UnassignMutation } from '@/__generated__/incidentGroupAssigneeUnassignMutation.graphql';
import { RequirementFieldset } from '@/app/components/access/requirement-fieldset';
import { noop } from '@/app/components/shared';
import { InfoCell } from '@/app/components/shared/info-cell';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { useAssigneeOptions } from '../../tickets/hooks/use-assignee-options';
import type { IncidentGroupRow } from './insight-group-row-fields';

// The answer is the row's fields: the assignee and its id are among them, so the record is rewritten in place.
const assignMutation = graphql`
  mutation incidentGroupAssigneeAssignMutation($input: AssignInsightGroupInput!) {
    assignInsightGroup(input: $input) {
      ...insightGroupRowFields_insightGroup
    }
  }
`;

const unassignMutation = graphql`
  mutation incidentGroupAssigneeUnassignMutation($input: InsightGroupIdInput!) {
    unassignInsightGroup(input: $input) {
      ...insightGroupRowFields_insightGroup
    }
  }
`;

/** The picker's trigger before the incident is read: an avatar with nothing in it yet (drawn as its skeleton). */
const UNREAD_ASSIGNEE = { id: '', name: '' };

interface IncidentGroupAssigneeProps {
  incident?: IncidentGroupRow;
  /** After the incident changed hands: the caller's audit trail has a new entry. */
  onAssignmentChanged?: () => void;
}

/**
 * Who owns the whole problem: the compact assignee picker (the ticket board's) beside the holder's name, on the
 * details panel and on a row of the Incidents list. Assigning is independent of status. It can take a row out of a
 * list narrowed by assignee, so the incidents lists are marked changed. Without the incident (or in a loading scope)
 * it draws itself: the picker's avatar trigger inert and its avatar a skeleton, the name a bar.
 */
export function IncidentGroupAssignee({ incident, onAssignmentChanged }: IncidentGroupAssigneeProps) {
  const loading = useLoadingScope() || !incident;
  const { toast } = useToast();
  const { options, isLoading, onSearchChange, requires: people } = useAssigneeOptions();
  // RBAC: assigning needs Manage on Incidents, and View on Users and roles to list anyone. The lib's picker takes no
  // `disabled`, so a disabled fieldset draws it so.
  const manageIncidents = usePermissionRequirement('INCIDENTS_MANAGE');
  const requires = unmetRequirement(manageIncidents, people);
  const [commitAssign, isAssigning] = useMutation<AssignMutation>(assignMutation);
  const [commitUnassign, isUnassigning] = useMutation<UnassignMutation>(unassignMutation);

  const onError = (error: Error) => {
    toast({
      title: 'Error',
      description: getRelayErrorMessage(error, 'Failed to update the assignee'),
      variant: 'destructive',
    });
  };
  const onDone = (title: string, description: string) => () => {
    toast({ title, description, variant: 'success' });
    markListChanged('insights');
    onAssignmentChanged?.();
  };

  const handleAssign = (userId: string | null) => {
    if (!incident) return;
    if (userId === null) {
      commitUnassign({
        variables: { input: { id: incident.id } },
        onCompleted: onDone('Assignee removed', `"${incident.title}" is unassigned.`),
        onError,
      });
      return;
    }
    const name = options.find(option => option.value === userId)?.label ?? 'a technician';
    commitAssign({
      variables: { input: { id: incident.id, assigneeId: userId } },
      onCompleted: onDone('Incident assigned', `"${incident.title}" is now with ${name}.`),
      onError,
    });
  };

  const assignee = incident?.assignee;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-[var(--spacing-system-xs)]">
      {/* In a table row only the picker is its own control; the name beside it opens the row like the rest of it. */}
      <div data-no-row-click className="shrink-0">
        <RequirementFieldset requires={requires}>
          <AssigneeDropdown
            variant="compact"
            currentAssignee={
              loading
                ? UNREAD_ASSIGNEE
                : assignee
                  ? { id: assignee.id, name: assignee.name, avatarSrc: assignee.avatarUrl, deleted: assignee.deleted }
                  : undefined
            }
            options={options}
            isLoading={isLoading}
            onSearchChange={onSearchChange}
            isPending={isAssigning || isUnassigning}
            onAssign={handleAssign}
            onTriggerClick={loading ? noop : undefined}
          />
        </RequirementFieldset>
      </div>
      <InfoCell
        loading={loading}
        value={
          // Unread is not unassigned: the cell draws its bar.
          loading ? undefined : assignee ? (
            <span className={assignee.deleted ? 'text-ods-error' : undefined}>{assignee.name}</span>
          ) : (
            <span className="text-ods-text-secondary">Unassigned</span>
          )
        }
        label=""
      />
    </div>
  );
}
