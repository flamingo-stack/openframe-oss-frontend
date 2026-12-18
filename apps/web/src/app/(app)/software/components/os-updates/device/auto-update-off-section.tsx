'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { Button, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { autoUpdateOffSectionQuery as AutoUpdateOffSectionQueryType } from '@/__generated__/autoUpdateOffSectionQuery.graphql';
import { routes } from '@/lib/routes';
import { readStoredPolicy } from '../policy/os-policy-stored-fields';
import { DeviceOsSection } from './device-os-section';
import { policyToJoin } from './policy-to-join';
import { useJoinOsUpdatePolicy } from './use-join-os-update-policy';

/** Read only while the section shows: the policy Turn On adds the device to is chosen here, and restated whole. */
const autoUpdateOffSectionQuery = graphql`
  query autoUpdateOffSectionQuery {
    osUpdatePolicies {
      ...osPolicyStoredFields_policy
    }
  }
`;

const OFF = `Off: this device isn't in any auto-update policy, so it updates only when you run "Update All" or "Install Now".`;
const NO_POLICY = `${OFF} No policy takes devices of its type and customer yet.`;

interface AutoUpdateOffSectionProps {
  machineId: string;
  organizationId: string | null;
  productType: string | null | undefined;
  deviceName: string;
  onChanged: () => void;
}

/**
 * AUTO-UPDATE of a manageable device in no policy (design D1b): one line, and Turn On beside the label adds it to the
 * policy that takes it (Add Policy when none does).
 */
export function AutoUpdateOffSection(props: AutoUpdateOffSectionProps) {
  return (
    <LoadingSuspense label="Loading the policies">
      <AutoUpdateOffSectionReader {...props} />
    </LoadingSuspense>
  );
}

function AutoUpdateOffSectionReader(props: AutoUpdateOffSectionProps) {
  if (useLoadingScope())
    return (
      <OffSection
        description={OFF}
        action={
          <Button variant="outline" disabled>
            Turn On
          </Button>
        }
      />
    );
  return <AutoUpdateOffSectionQuery {...props} />;
}

function AutoUpdateOffSectionQuery({
  machineId,
  organizationId,
  productType,
  deviceName,
  onChanged,
}: AutoUpdateOffSectionProps) {
  const data = useLazyLoadQuery<AutoUpdateOffSectionQueryType>(
    autoUpdateOffSectionQuery,
    {},
    { fetchPolicy: 'store-and-network' },
  );
  const { join, joining } = useJoinOsUpdatePolicy(machineId, deviceName, onChanged);
  const policy = policyToJoin(data.osUpdatePolicies.map(readStoredPolicy), productType, organizationId);
  if (!policy) {
    return (
      <OffSection
        description={NO_POLICY}
        action={
          <Button variant="outline" href={routes.software.osPolicyNew}>
            Add Policy
          </Button>
        }
      />
    );
  }
  return (
    <OffSection
      description={OFF}
      action={
        <Button variant="outline" onClick={() => join(policy)} disabled={joining}>
          Turn On
        </Button>
      }
    />
  );
}

function OffSection({ description, action }: { description: string; action: ReactNode }) {
  return (
    <DeviceOsSection title="Auto-Update" actions={action}>
      <p className="text-ods-text-secondary text-h6">{description}</p>
    </DeviceOsSection>
  );
}
