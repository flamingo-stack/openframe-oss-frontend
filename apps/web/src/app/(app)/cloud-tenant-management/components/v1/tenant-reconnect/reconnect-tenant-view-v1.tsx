'use client';
// Main's apps/web/src/app/(app)/cloud-tenant-management/components/tenant-reconnect/reconnect-tenant-view.tsx, rendered while tenant-management-v2 is off. Deleted with the flag.

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { leavePage } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import {
  NotFoundError,
  type PageActionButton,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { reconnectTenantViewV1Query as ReconnectTenantViewQueryType } from '@/__generated__/reconnectTenantViewV1Query.graphql';
import { SectionLoadError, useRetryKey } from '@/app/components/shared';
import { routes } from '@/lib/routes';
import { ConsentBlock } from '../../consent/consent-block';
import { MINT_FAILED, useStartConsent } from '../../consent/use-start-consent';
import { SAVE_PLACEHOLDER, TenantFormFrame } from '../../shared/tenant-form-frame';
import { useCheckConnectionV1 } from '../consent/use-check-connection-v1';
import { TenantIdentityCardV1 } from '../tenant-detail/tenant-summary-card-v1';

const reconnectTenantViewV1Query = graphql`
  query reconnectTenantViewV1Query($id: ID!) {
    directoryConnection(connectionId: $id) {
      id
      name
      provider
      consentUrl
      ...tenantSummaryCardV1_identity
    }
  }
`;

/**
 * The page's record and everything that waits for it. In a loading scope (the view's Suspense fallback, or the
 * module's flag window) the chrome is real, the identity card and the consent block draw their own loading states,
 * and nothing is read or minted.
 */
function ReconnectTenantContent({ id }: { id: string }) {
  if (useLoadingScope()) {
    return (
      <TenantFormFrame title="Reconnect Tenant Integration" tenant={{ id, loading: true }}>
        <TenantIdentityCardV1 connection={null} />
        <ConsentBlock mode="reconnect" provider={null} />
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
    reconnectTenantViewV1Query,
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
  const { check, isChecking, verdict } = useCheckConnectionV1(connectionId);

  const actions: PageActionButton[] = [
    {
      ...SAVE_PLACEHOLDER,
      // Nothing of its own to write: back to the details page, which the probe has already updated.
      onClick: () => leavePage(router, routes.cloudTenantManagement.details(id)),
      disabled: !connection || isMinting || isChecking,
    },
  ];

  return (
    <TenantFormFrame title="Reconnect Tenant Integration" tenant={{ id, name: connection?.name }} actions={actions}>
      {connection ? (
        <>
          <TenantIdentityCardV1 connection={connection} />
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
        </>
      ) : (
        <NotFoundError message="Tenant not found" onHome={() => router.replace(routes.cloudTenantManagement.list)} />
      )}
    </TenantFormFrame>
  );
}

/** `/cloud-tenant-management/reconnect` (Figma 2108-81037): the identity card over the re-approve consent card. */
export function ReconnectTenantViewV1({ id }: { id: string }) {
  return (
    <LoadingSuspense live label="Loading tenant">
      <ReconnectTenantContent id={id} />
    </LoadingSuspense>
  );
}
