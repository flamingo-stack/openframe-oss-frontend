'use client';

import { CheckCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useAdminRoleGate, usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useStepActionState } from '../use-step-action-state';
import { MonitoringPolicyForm, type MonitoringStepProps, POLICIES_INTRO } from './monitoring-policy-form';

/** Why the step offers no form to a person the Fleet proxy refuses. */
export const MONITORING_STEP_REFUSED =
  'Policies run on Fleet, which only the Owner and Admins can use. Ask your administrator if you need it.';

/**
 * The "Monitoring" onboarding step. Policies live in Fleet, behind the gateway's `/tools/**` proxy, which the backend
 * opens only to the Owner and Admins (`useAdminRoleGate`, RBAC, CU-17tkuw6b73x). The tour keeps a step's body mounted
 * while its row is collapsed, so the form, whose hooks read Fleet, mounts only once the answer is yes: while `/me` is
 * read the step is its introduction, and a refused person gets the reason and Mark as Complete (or they could never
 * finish the tour). Creating a policy also needs Manage on Monitoring.
 */
export function MonitoringStep(props: MonitoringStepProps) {
  const fleet = useAdminRoleGate();
  const addRequires = usePermissionRequirement('MONITORING_MANAGE');
  if (fleet === 'allowed') return <MonitoringPolicyForm {...props} addRequires={addRequires} />;
  return <MonitoringStepWithoutForm {...props} refused={fleet === 'denied'} />;
}

/** The step with no form: its introduction while access is read; once refused, also why and Mark as Complete. */
function MonitoringStepWithoutForm({
  onComplete,
  completed,
  completing,
  refused,
}: MonitoringStepProps & { refused: boolean }) {
  const actions = useStepActionState({ completing });
  return (
    <div className="flex w-full flex-col gap-[var(--spacing-system-l)]">
      <p className="text-ods-text-primary text-h4">{POLICIES_INTRO}</p>
      {refused && <p className="text-ods-text-secondary text-h4">{MONITORING_STEP_REFUSED}</p>}
      {refused && !completed && (
        <Button
          variant="outline"
          leftIcon={<CheckCircleIcon className="size-5" />}
          onClick={() => {
            actions.begin('complete');
            onComplete?.();
          }}
          loading={actions.complete.loading}
          disabled={actions.complete.disabled}
          className="w-full content-md:w-auto content-md:self-end"
        >
          Mark as Complete
        </Button>
      )}
    </div>
  );
}
