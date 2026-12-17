'use client';

import { NotFoundError } from '@flamingo-stack/openframe-frontend-core';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { editOsPolicyViewQuery as EditOsPolicyViewQueryType } from '@/__generated__/editOsPolicyViewQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { routes } from '@/lib/routes';
import { OsPolicyForm } from './os-policy-form';
import { NEW_POLICY_VALUES } from './os-policy-schema';
import { readStoredPolicy, toFormValues } from './os-policy-stored-fields';

const editOsPolicyViewQuery = graphql`
  query editOsPolicyViewQuery($id: ID!) {
    osUpdatePolicy(id: $id) {
      ...osPolicyStoredFields_policy
    }
  }
`;

/** `/software/os/policy?id=` (design P2b): the stored policy in the form, the form locked while it loads. */
export function EditOsPolicyView({ policyId, loading }: { policyId: string; loading: boolean }) {
  return (
    <LoadingSuspense live gated={loading} label="Loading the policy">
      <EditOsPolicyReader policyId={policyId} />
    </LoadingSuspense>
  );
}

function EditOsPolicyReader({ policyId }: { policyId: string }) {
  if (useLoadingScope()) return <OsPolicyForm policyId={policyId} initialValues={NEW_POLICY_VALUES} loading />;
  return <EditOsPolicyQuery policyId={policyId} />;
}

function EditOsPolicyQuery({ policyId }: { policyId: string }) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<EditOsPolicyViewQueryType>(
    editOsPolicyViewQuery,
    { id: policyId },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  // Under the page's title and Back, so the header keeps its way back to Settings.
  if (!data.osUpdatePolicy) {
    return (
      <PageLoadFailure title="Policy" listHref={routes.software.osSettings}>
        <NotFoundError message="Policy not found" />
      </PageLoadFailure>
    );
  }
  const policy = readStoredPolicy(data.osUpdatePolicy);
  return (
    <OsPolicyForm
      // A refetch that brings another version of the policy starts the form over from it.
      key={`${policy.id}:${retryKey}`}
      policyId={policy.id}
      initialValues={toFormValues(policy)}
      initialMachineIds={policy.machineIds}
    />
  );
}
