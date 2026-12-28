'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { Button, LoadError, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { autoUpdateOffSectionQuery as AutoUpdateOffSectionQueryType } from '@/__generated__/autoUpdateOffSectionQuery.graphql';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared/content-error-boundary';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { loadErrorProps } from '@/lib/query-state';
import { routes } from '@/lib/routes';
import { DeviceOsSection } from './device-os-section';
import { policyToJoin } from './policy-to-join';
import { useJoinOsUpdatePolicy } from './use-join-os-update-policy';

/** Read only while the section shows: the policy Turn On adds the device to is chosen here. */
const autoUpdateOffSectionQuery = graphql`
  query autoUpdateOffSectionQuery {
    osUpdatePolicies {
      id
      name
      osProductType
      organizationIds
    }
  }
`;

const TITLE = 'Auto-Update';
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
 * policy that takes it (Add Policy when none does). With its own boundary: the section comes and goes with the device's
 * policy while the OS tab stays, and a failed read leaves the other sections in place.
 */
export function AutoUpdateOffSection(props: AutoUpdateOffSectionProps) {
  return (
    <ContentErrorBoundary
      label="AutoUpdateOffSection"
      fallback={(retry, { isOffline }) => (
        <DeviceOsSection title={TITLE}>
          <LoadError {...loadErrorProps(isOffline, "Couldn't load the auto-update policies.", retry)} />
        </DeviceOsSection>
      )}
    >
      <AutoUpdateOffSectionBoundary {...props} />
    </ContentErrorBoundary>
  );
}

function AutoUpdateOffSectionBoundary(props: AutoUpdateOffSectionProps) {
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
    { fetchPolicy: 'store-and-network', fetchKey: useRetryKey() },
  );
  const { join, joining } = useJoinOsUpdatePolicy(machineId, deviceName, onChanged);
  // RBAC: adding a policy and joining one need Manage on Software.
  const requires = usePermissionRequirement('SOFTWARE_MANAGE');
  const policy = policyToJoin(data.osUpdatePolicies, productType, organizationId);
  if (!policy) {
    return (
      <OffSection
        description={NO_POLICY}
        action={
          <RequirementTooltip requires={requires}>
            <Button variant="outline" href={routes.software.osPolicyNew} disabled={isUnmet(requires)}>
              Add Policy
            </Button>
          </RequirementTooltip>
        }
      />
    );
  }
  return (
    <OffSection
      description={OFF}
      action={
        <RequirementTooltip requires={requires}>
          <Button variant="outline" onClick={() => join(policy)} disabled={joining || isUnmet(requires)}>
            Turn On
          </Button>
        </RequirementTooltip>
      }
    />
  );
}

function OffSection({ description, action }: { description: string; action: ReactNode }) {
  return (
    <DeviceOsSection title={TITLE} actions={action}>
      <p className="text-ods-text-secondary text-h6">{description}</p>
    </DeviceOsSection>
  );
}
