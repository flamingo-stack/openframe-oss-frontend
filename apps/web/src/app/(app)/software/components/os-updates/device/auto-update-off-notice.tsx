'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { autoUpdateOffNoticeQuery as AutoUpdateOffNoticeQueryType } from '@/__generated__/autoUpdateOffNoticeQuery.graphql';
import { routes } from '@/lib/routes';
import { readStoredPolicy } from '../policy/os-policy-stored-fields';
import { OsNotice } from '../shared/os-notice';
import { policyToJoin } from './policy-to-join';
import { useJoinOsUpdatePolicy } from './use-join-os-update-policy';

/** Read only while the notice shows: the policy Turn On adds the device to is chosen here, and restated whole. */
const autoUpdateOffNoticeQuery = graphql`
  query autoUpdateOffNoticeQuery {
    osUpdatePolicies {
      ...osPolicyStoredFields_policy
    }
  }
`;

const LEAD = `This device isn't in an auto-update policy. OpenFrame installs updates on it only when you run "Update All" or "Install Now"; Windows' own updates keep working.`;

interface AutoUpdateOffNoticeProps {
  machineId: string;
  organizationId: string | null;
  productType: string | null | undefined;
  deviceName: string;
  onChanged: () => void;
}

/** AUTO-UPDATE of a manageable device in no policy (design D1b): Turn On adds it to the policy that takes it. */
export function AutoUpdateOffNotice(props: AutoUpdateOffNoticeProps) {
  return (
    <LoadingSuspense label="Loading the policies">
      <AutoUpdateOffNoticeReader {...props} />
    </LoadingSuspense>
  );
}

function AutoUpdateOffNoticeReader(props: AutoUpdateOffNoticeProps) {
  if (useLoadingScope())
    return <OffNotice description={LEAD} action={{ label: 'Turn On', primary: true, disabled: true }} />;
  return <AutoUpdateOffNoticeQuery {...props} />;
}

function AutoUpdateOffNoticeQuery({
  machineId,
  organizationId,
  productType,
  deviceName,
  onChanged,
}: AutoUpdateOffNoticeProps) {
  const data = useLazyLoadQuery<AutoUpdateOffNoticeQueryType>(
    autoUpdateOffNoticeQuery,
    {},
    { fetchPolicy: 'store-and-network' },
  );
  const { join, joining } = useJoinOsUpdatePolicy(machineId, deviceName, onChanged);
  const policy = policyToJoin(data.osUpdatePolicies.map(readStoredPolicy), productType, organizationId);
  if (!policy) {
    return (
      <OffNotice
        description={`${LEAD} No policy takes devices of its type and customer yet.`}
        action={{ label: 'Add Policy', primary: true, href: routes.software.osPolicyNew }}
      />
    );
  }
  return (
    <OffNotice
      description={`${LEAD} "Turn On" adds it to the ${policy.name} policy.`}
      action={{ label: 'Turn On', primary: true, onClick: () => join(policy), disabled: joining }}
    />
  );
}

type OffNoticeAction = NonNullable<Parameters<typeof OsNotice>[0]['actions']>[number];

function OffNotice({ description, action }: { description: string; action: OffNoticeAction }) {
  return <OsNotice tone="info" title="Auto-update is off" description={description} actions={[action]} />;
}
