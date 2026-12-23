'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { deviceAutoUpdateSummary_policy$key } from '@/__generated__/deviceAutoUpdateSummary_policy.graphql';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { SummaryCard } from '../../shared/summary-card';
import { restartLabel, whenLabel } from '../shared/os-update-presentation';

const deviceAutoUpdateSummaryFragment = graphql`
  fragment deviceAutoUpdateSummary_policy on OsUpdatePolicy {
    name
    enabled
    restartDeadlineSeconds
    installWindow {
      daysOfWeek
      fromTime
      toTime
    }
    daysAfterRelease
  }
`;

/** AUTO-UPDATE of a device in a policy (design D1): whether it installs on its own, the policy, its restart and window. */
export function DeviceAutoUpdateSummary({ policy: ref }: { policy: deviceAutoUpdateSummary_policy$key | null }) {
  const policy = useFragment(deviceAutoUpdateSummaryFragment, useLoadingScope() ? null : ref);
  return (
    <SummaryCard
      columns={4}
      fields={[
        { label: 'Auto-update', value: policy ? (policy.enabled ? 'On' : 'Off') : EMPTY_VALUE },
        { label: 'Policy', value: policy?.name ?? EMPTY_VALUE },
        { label: 'Restart', value: policy ? restartLabel(policy.restartDeadlineSeconds) : EMPTY_VALUE },
        { label: 'When', value: policy ? whenLabel(policy.installWindow, policy.daysAfterRelease) : EMPTY_VALUE },
      ]}
    />
  );
}
