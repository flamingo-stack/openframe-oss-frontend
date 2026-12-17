'use client';

import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { autoUpdateSection_policy$key } from '@/__generated__/autoUpdateSection_policy.graphql';
import type { autoUpdateSection_state$key } from '@/__generated__/autoUpdateSection_state.graphql';
import { OsUpdateManageabilityState } from '@/generated/schema-enums';
import { routes } from '@/lib/routes';
import { AutoUpdateOffNotice } from './auto-update-off-notice';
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
  const actions = policy ? (
    <Button variant="outline" href={routes.software.osPolicy(policy.id)}>
      Open Policy
    </Button>
  ) : undefined;

  if (!state || policy) {
    return (
      <DeviceOsSection title="Auto-Update" actions={actions}>
        <DeviceAutoUpdateSummary policy={policy ?? null} />
      </DeviceOsSection>
    );
  }
  return (
    <DeviceOsSection title="Auto-Update">
      {state.manageability?.state === OsUpdateManageabilityState.NOT_MANAGEABLE ? (
        <CantManageNotice state={state} />
      ) : (
        <AutoUpdateOffNotice {...device} productType={state.osProductType} />
      )}
    </DeviceOsSection>
  );
}
