'use client';
'use no memo';

import { Input, Label } from '@flamingo-stack/openframe-frontend-core';
import { CheckCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type ActionRequirement, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { DEVICE_PICKER_TABLE_KEY, DevicePicker } from '@/app/components/shared/device-selector/device-picker';
import { useAdminRoleGate, usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { routes } from '@/lib/routes';
import type { Device } from '../../devices/types/device.types';
import { getFleetHostId } from '../../devices/utils/device-action-utils';
import { usePolicies } from '../../monitoring/hooks/use-policies';
import { usePolicyDevices } from '../../monitoring/policy/hooks/use-policy-devices';
import { useReplacePolicyHosts } from '../../monitoring/policy/hooks/use-policy-hosts';
import { fleetQuerySchema } from '../../monitoring/utils/fleet-query-schema';
import { ScriptEditor } from '../../scripts/shared/components/script-editor';
import { onboardingHintUrl } from '../onboarding-coach-marks';
import { useStepActionState } from '../use-step-action-state';
import { FullFormLink } from './full-form-link';

const monitoringPolicySchema = z.object({
  name: z.string().min(1, 'Please enter a policy name'),
  query: fleetQuerySchema('Please enter a query'),
});

type MonitoringPolicyValues = z.infer<typeof monitoringPolicySchema>;

const getDeviceKey = (d: Device) => {
  const id = getFleetHostId(d);
  return id !== undefined ? String(id) : undefined;
};

type MonitoringStepProps = {
  onComplete?: () => void;
  completed?: boolean;
  completing?: boolean;
};

const POLICIES_INTRO =
  'Policies are rule sets that watch your devices. Set a threshold for things like CPU, disk, or memory, then assign the policy to devices. When a device crosses the line, you get an alert right away.';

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

/**
 * The form of the "Monitoring" onboarding step — a trimmed version of the full
 * create-policy form ({@link ../../monitoring/policy/components/edit-policy-page}).
 * It reuses the same data layer (`usePolicies`, `usePolicyDevices`,
 * `useReplacePolicyHosts`) and the shared `DeviceSelector`. On "Add Policy" it
 * creates the policy, assigns the selected devices, then redirects to the policy
 * details page with the coach-mark hint.
 */
function MonitoringPolicyForm({
  onComplete,
  completed,
  completing,
  addRequires,
}: MonitoringStepProps & { addRequires: ActionRequirement }) {
  const router = useRouter();
  const pathname = usePathname();
  const { toast } = useToast();

  const { createPolicy, isCreating } = usePolicies();
  const { devices: policyDevices, isLoading: isLoadingDevices } = usePolicyDevices();
  const replacePolicyHostsMutation = useReplacePolicyHosts();
  const isSaving = isCreating || replacePolicyHostsMutation.isPending;
  const actions = useStepActionState({ completing, primaryBusy: isSaving });

  const [selectedFleetHostIds, setSelectedFleetHostIds] = useState<Set<number>>(new Set());
  const stringSelectedIds = useMemo(
    () => new Set(Array.from(selectedFleetHostIds).map(String)),
    [selectedFleetHostIds],
  );
  const handleDeviceSelectionChange = useCallback((ids: Set<string>) => {
    setSelectedFleetHostIds(
      new Set(
        Array.from(ids)
          .map(Number)
          .filter(n => !Number.isNaN(n)),
      ),
    );
  }, []);

  const form = useForm<MonitoringPolicyValues>({
    resolver: zodResolver(monitoringPolicySchema),
    defaultValues: { name: '', query: '' },
    mode: 'onChange',
  });

  const handleAddPolicy = form.handleSubmit(
    data => {
      createPolicy(
        { name: data.name, description: '', query: data.query, platform: undefined },
        {
          onSuccess: async policy => {
            const hostIds = Array.from(selectedFleetHostIds);
            try {
              if (hostIds.length > 0) {
                await replacePolicyHostsMutation.mutateAsync({ policyId: policy.id, hostIds });
              }
            } catch {
              // Policy created but host assignment failed — error toast shown by the mutation hook.
            }
            // A successful create completes the onboarding step (if not already done).
            if (!completed) onComplete?.();
            router.push(onboardingHintUrl(routes.monitoring.policy(policy.id), 'policies', pathname));
          },
        },
      );
    },
    errors => {
      const first = Object.values(errors)[0] as { message?: string } | undefined;
      toast({
        title: 'Cannot add policy yet',
        description: first?.message ?? 'Please fill in all required fields.',
        variant: 'destructive',
      });
    },
  );

  return (
    <div className="flex w-full flex-col gap-[var(--spacing-system-l)]">
      <p className="text-ods-text-primary text-h4">{POLICIES_INTRO}</p>

      {/* Name */}
      <Controller
        name="name"
        control={form.control}
        render={({ field, fieldState }) => (
          <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
            <Label className="text-ods-text-primary text-h4">Name</Label>
            <Input
              type="text"
              value={field.value}
              onChange={field.onChange}
              placeholder="Enter Policy Name"
              error={fieldState.error?.message}
              invalid={!!fieldState.error}
            />
          </div>
        )}
      />

      {/* Query */}
      <Controller
        name="query"
        control={form.control}
        render={({ field }) => (
          <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
            <Label className="text-ods-text-primary text-h4">Query</Label>
            <ScriptEditor value={field.value} onChange={field.onChange} shell="sql" height="240px" />
          </div>
        )}
      />

      {/* Devices */}
      <DevicePicker
        tableStorageKey={DEVICE_PICKER_TABLE_KEY.onboardingPolicy}
        devices={policyDevices}
        loading={isLoadingDevices}
        selectedIds={stringSelectedIds}
        getDeviceKey={getDeviceKey}
        onSelectionChange={handleDeviceSelectionChange}
        disabled={isSaving}
        showSelectionModeRadio={false}
        addAllBehavior="merge"
        isDeviceDisabled={d => (getFleetHostId(d) === undefined ? 'Fleet agent is\nnot installed' : undefined)}
      />

      {/* Footer: full-form link (left) + Mark as Complete + Add Policy (right) */}
      <div className="flex w-full flex-col gap-[var(--spacing-system-m)] content-md:flex-row content-md:items-center">
        <FullFormLink href={routes.monitoring.policyNew} label="Full Policy Form" />
        <div className="flex flex-1 flex-col gap-[var(--spacing-system-m)] content-md:flex-row content-md:items-center">
          {!completed ? (
            <Button
              variant="outline"
              leftIcon={<CheckCircleIcon className="size-5" />}
              onClick={() => {
                actions.begin('complete');
                onComplete?.();
              }}
              loading={actions.complete.loading}
              disabled={actions.complete.disabled}
              className="w-full content-md:flex-1"
            >
              Mark as Complete
            </Button>
          ) : (
            // Keep the completed step's primary button its own width — don't let it
            // stretch into the removed "Mark as Complete" slot.
            <div className="hidden content-md:block content-md:flex-1" aria-hidden />
          )}
          <RequirementTooltip requires={addRequires} className="w-full content-md:flex-1">
            <Button
              variant="accent"
              onClick={() => {
                actions.begin('primary');
                handleAddPolicy();
              }}
              loading={actions.primary.loading}
              disabled={actions.primary.disabled || isUnmet(addRequires)}
              className="w-full content-md:flex-1"
            >
              Add Policy
            </Button>
          </RequirementTooltip>
        </div>
      </div>
    </div>
  );
}
