'use client';

import {
  AssigneeDropdown,
  unmetRequirement,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMutation } from 'react-relay';
import type { PayloadError } from 'relay-runtime';
import type { assignInsightMutation as AssignInsightMutationType } from '@/__generated__/assignInsightMutation.graphql';
import type { unassignInsightMutation as UnassignInsightMutationType } from '@/__generated__/unassignInsightMutation.graphql';
import { RequirementFieldset } from '@/app/components/access/requirement-fieldset';
import { noop } from '@/app/components/shared';
import { InfoCell } from '@/app/components/shared/info-cell';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { assignInsightMutation } from '@/graphql/insights/assign-insight-mutation';
import { unassignInsightMutation } from '@/graphql/insights/unassign-insight-mutation';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { useAssigneeOptions } from '../../tickets/hooks/use-assignee-options';
import type { IncidentRow } from '../utils/incident-transform';

/**
 * The "Assigned" cell of the summary card and of the Incidents table: the
 * compact assignee picker (the same one the ticket board uses) beside the
 * current holder's name. Assigning is independent of status — an incident can
 * change hands while snoozed. An assignment moves the Assigned funnel's counts
 * and can take the row out of a list narrowed by assignee: it marks the
 * incidents lists changed, and the one on screen reads its page again.
 *
 * Without the incident (or in a loading scope) it draws itself: the picker's
 * compact avatar trigger, inert, its avatar a skeleton, and the name a bar under the same empty label.
 */
/** The picker's trigger before the incident is read: an avatar with nothing in it yet (drawn as its skeleton). */
const UNREAD_ASSIGNEE = { id: '', name: '' };

interface IncidentAssigneeProps {
  incident?: IncidentRow;
  onAssignmentChanged?: (groupId: string) => void;
}

export function IncidentAssignee({ incident, onAssignmentChanged }: IncidentAssigneeProps) {
  const loading = useLoadingScope() || !incident;
  const { toast } = useToast();
  const { options, isLoading, onSearchChange, requires: people } = useAssigneeOptions();
  // RBAC: assigning needs Manage on Incidents, and View on Users and roles to list anyone. The lib's picker takes no
  // `disabled`, so a disabled fieldset draws it so.
  const manageIncidents = usePermissionRequirement('INCIDENTS_MANAGE');
  const requires = unmetRequirement(manageIncidents, people);
  const [commitAssign, isAssigning] = useMutation<AssignInsightMutationType>(assignInsightMutation);
  const [commitUnassign, isUnassigning] = useMutation<UnassignInsightMutationType>(unassignInsightMutation);

  const onError = (error: unknown) => {
    toast({
      title: 'Error',
      description: getRelayErrorMessage(error, 'Failed to update the assignee'),
      variant: 'destructive',
    });
  };

  const handleAssign = (userId: string | null) => {
    if (!incident) return;
    const completeAssignment = (
      updatedFindingId: string | undefined,
      errors: PayloadError[] | null,
      confirmation: { title: string; description: string },
    ) => {
      const assignmentFailed = Boolean(errors?.length) || updatedFindingId !== incident.id;
      if (assignmentFailed) {
        onError({ source: { errors } });
        return;
      }
      toast({ ...confirmation, variant: 'success' });
      markListChanged('insights');
      if (incident.insightGroupId) onAssignmentChanged?.(incident.insightGroupId);
    };
    if (userId === null) {
      commitUnassign({
        variables: { input: { id: incident.id } },
        onCompleted: (response, errors) =>
          completeAssignment(response?.unassignInsight?.id, errors, {
            title: 'Assignee removed',
            description: `"${incident.title}" is unassigned.`,
          }),
        onError,
      });
      return;
    }
    const name = options.find(option => option.value === userId)?.label ?? 'a technician';
    commitAssign({
      variables: { input: { id: incident.id, assigneeId: userId } },
      onCompleted: (response, errors) =>
        completeAssignment(response?.assignInsight?.id, errors, {
          title: 'Incident assigned',
          description: `"${incident.title}" is now with ${name}.`,
        }),
      onError,
    });
  };

  const assignee = incident?.assignee;

  return (
    <div className="flex min-w-0 flex-1 items-center gap-[var(--spacing-system-xs)]">
      {/* In a table row only the picker is its own control; the name beside it opens the row like the rest of it. */}
      <div data-no-row-click className="shrink-0">
        {/* While loading the picker is its avatar trigger, inert: the avatar draws its own skeleton in the scope. */}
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
