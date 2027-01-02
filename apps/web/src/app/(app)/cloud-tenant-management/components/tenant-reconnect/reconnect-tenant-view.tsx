'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  NotFoundError,
  type PageActionButton,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { reconnectTenantViewQuery as ReconnectTenantViewQueryType } from '@/__generated__/reconnectTenantViewQuery.graphql';
import { SectionLoadError, useRetryKey } from '@/app/components/shared';
import { routes } from '@/lib/routes';
import { isReadable } from '../../utils/tenant-presentation';
import { ConsentBlock } from '../consent/consent-block';
import { useCheckConnection } from '../consent/use-check-connection';
import { MINT_FAILED, useStartConsent } from '../consent/use-start-consent';
import { SAVE_PLACEHOLDER, TenantFormFrame } from '../shared/tenant-form-frame';
import { TenantIdentityCard } from '../tenant-detail/tenant-summary-card';
import { AttributionFields, PendingAttributionFields } from '../tenant-form/attribution-fields';
import { readTenantFormRecord } from '../tenant-form/tenant-form-helpers';
import { useReconnectTenantForm } from './use-reconnect-tenant-form';

const reconnectTenantViewQuery = graphql`
  query reconnectTenantViewQuery($id: ID!) {
    directoryConnection(connectionId: $id) {
      id
      provider
      consentUrl
      ...tenantSummaryCard_identity
      ...tenantFormHelpers_connection
    }
  }
`;

/**
 * The page's record and everything that waits for it. In a loading scope (the view's Suspense fallback, or the
 * module's flag window) the chrome is real, the identity card, the consent block and the customers draw their own
 * loading states, and nothing is read or minted.
 */
function ReconnectTenantContent({ id }: { id: string }) {
  if (useLoadingScope()) {
    return (
      <TenantFormFrame title="Reconnect Tenant Integration" tenant={{ id, loading: true }}>
        <TenantIdentityCard connection={null} />
        <ConsentBlock mode="reconnect" provider={null} />
        <PendingAttributionFields />
      </TenantFormFrame>
    );
  }
  return <ReconnectTenantContentQuery id={id} />;
}

function ReconnectTenantContentQuery({ id }: { id: string }) {
  const router = useRouter();
  const retryKey = useRetryKey();
  // `store-or-network`: the mint below fires on mount, and a background refetch of `consentUrl` that
  // landed after it would write the old, empty value back over the fresh link. The store holds what
  // the details page just read; a reload fetches. (Not network-only either: under StrictMode Relay's
  // remount refetch re-suspends it forever, a request every ~300ms.)
  const { directoryConnection: connection } = useLazyLoadQuery<ReconnectTenantViewQueryType>(
    reconnectTenantViewQuery,
    { id },
    { fetchPolicy: 'store-or-network', fetchKey: retryKey },
  );
  const connectionId = connection?.id ?? null;
  const outstandingUrl = connection?.consentUrl ?? null;
  // An outstanding link stays: minting would void the one the customer's admin may already hold.
  // No link → the page IS the request for one.
  const { mint, isMinting, mintFailed } = useStartConsent(connectionId, {
    autoMintWhen: connectionId !== null && !outstandingUrl,
  });
  const { check, isChecking, verdict } = useCheckConnection(connectionId);
  // The customers wait for this page's own check (Figma 3287-10542): a revoked grant lists no rule values.
  const readable = verdict?.kind === 'answered' && isReadable(verdict.access.state);
  const record = connection ? readTenantFormRecord(connection) : null;
  const { attributionForm, handleSave, isSaving } = useReconnectTenantForm(id, record, readable);

  const actions: PageActionButton[] = [
    {
      ...SAVE_PLACEHOLDER,
      onClick: handleSave,
      disabled: !connection || isMinting || isChecking || isSaving,
      loading: isSaving,
    },
  ];

  return (
    <TenantFormFrame title="Reconnect Tenant Integration" tenant={{ id, name: record?.values.name }} actions={actions}>
      {connection && record ? (
        <>
          <TenantIdentityCard connection={connection} />
          {mintFailed && !isMinting && !outstandingUrl && (
            <SectionLoadError message={`${MINT_FAILED}.`} onRetry={() => mint()} />
          )}
          <ConsentBlock
            mode="reconnect"
            provider={connection.provider}
            consentUrl={outstandingUrl}
            checking={isChecking}
            verdict={verdict}
            onCheck={check}
            disabled={isMinting}
          />
          <AttributionFields
            form={attributionForm}
            connectionId={connection.id}
            provider={connection.provider}
            readable={readable}
            locked={!readable}
            busy={isSaving}
            stored={record.attribution}
          />
        </>
      ) : (
        <NotFoundError message="Tenant not found" onHome={() => router.replace(routes.cloudTenantManagement.list)} />
      )}
    </TenantFormFrame>
  );
}

/**
 * `/cloud-tenant-management/reconnect` (Figma 3287-10542): the identity card over the re-approve consent card, then
 * the customers.
 */
export function ReconnectTenantView({ id }: { id: string }) {
  return (
    <LoadingSuspense live label="Loading tenant">
      <ReconnectTenantContent id={id} />
    </LoadingSuspense>
  );
}
