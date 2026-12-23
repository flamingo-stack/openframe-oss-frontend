'use client';

import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { autoUpdateSection_policy$key } from '@/__generated__/autoUpdateSection_policy.graphql';
import type { autoUpdateSection_state$key } from '@/__generated__/autoUpdateSection_state.graphql';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { OsUpdateManageabilityState } from '@/generated/schema-enums';
import { routes } from '@/lib/routes';
import { AutoUpdateOffSection } from './auto-update-off-section';
import { CantManageNotice } from './cant-manage-notice';
import { DeviceAutoUpdateSummary } from './device-auto-update-summary';
import { DeviceOsSection } from './device-os-section';

const autoUpdateSectionStateFragment = graphql`
  fragment autoUpdateSection_state on DeviceOsState {
    osProductType
    manageability {
      state
    }
    ...cantManageNotice_state
  }
`;

const autoUpdateSectionPolicyFragment = graphql`
  fragment autoUpdateSection_policy on OsUpdatePolicy {
    id
    ...deviceAutoUpdateSummary_policy
  }
`;

interface AutoUpdateSectionProps {
  state: autoUpdateSection_state$key | null;
  /** The policy that names the device; null when none does. */
  policy: autoUpdateSection_policy$key | null;
  machineId: string;
  organizationId: string | null;
  deviceName: string;
  onChanged: () => void;
}

/**
 * AUTO-UPDATE (designs D1, D1b, D1c): the device's policy, or why it has none: OpenFrame cannot manage it, or it is in
 * no policy yet and Turn On adds it to one.
 */
export function AutoUpdateSection({ state: stateRef, policy: policyRef, ...device }: AutoUpdateSectionProps) {
  const loading = useLoadingScope();
  const state = useFragment(autoUpdateSectionStateFragment, loading ? null : stateRef);
  const policy = useFragment(autoUpdateSectionPolicyFragment, loading ? null : policyRef);
  // RBAC: a policy opens in its form, which needs Manage on Software.
  const requires = usePermissionRequirement('SOFTWARE_MANAGE');
  const actions = policy ? (
    <RequirementTooltip requires={requires}>
      <Button variant="outline" href={routes.software.osPolicy(policy.id)} disabled={isUnmet(requires)}>
        Open Policy
      </Button>
    </RequirementTooltip>
  ) : undefined;

  if (!state || policy) {
    return (
      <DeviceOsSection title="Auto-Update" actions={actions}>
        <DeviceAutoUpdateSummary policy={policy ?? null} />
      </DeviceOsSection>
    );
  }
  if (state.manageability?.state !== OsUpdateManageabilityState.NOT_MANAGEABLE) {
    return <AutoUpdateOffSection {...device} productType={state.osProductType} />;
  }
  return (
    <DeviceOsSection title="Auto-Update">
      <CantManageNotice state={state} />
    </DeviceOsSection>
  );
}
