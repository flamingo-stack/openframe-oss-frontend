'use client';

import { NotFoundError } from '@flamingo-stack/openframe-frontend-core';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { LoadingWhen, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useEffect } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { osUpdateDetailContentQuery as OsUpdateDetailContentQueryType } from '@/__generated__/osUpdateDetailContentQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { useRevealHeld, useRevealPart, useRevealWait } from '@/app/components/shared/reveal-together';
import { OsUpdateDetail } from './os-update-detail';
import { OS_UPDATE_REVEAL } from './os-update-reveal';
import { useRestartPendingCount } from './use-restart-pending-count';

const osUpdateDetailContentQuery = graphql`
  query osUpdateDetailContentQuery($id: ID!) {
    osUpdate(id: $id) {
      exploited
      pendingDeviceCount
      ...osUpdateDetail_osUpdate
    }
  }
`;

/** The update's header, notices and summary (design U2, U2c), with its own boundary. */
interface OsUpdateDetailContentProps {
  osUpdateId: string;
  loading: boolean;
  /** Whether the id names no update, on every answer: the page drops what hangs off a missing one. */
  onMissing: (missing: boolean) => void;
}

export function OsUpdateDetailContent({ osUpdateId, loading, onMissing }: OsUpdateDetailContentProps) {
  useRevealWait(OS_UPDATE_REVEAL.update, true);
  return (
    <LoadingSuspense live gated={loading} label="Loading the update">
      <OsUpdateDetailReader osUpdateId={osUpdateId} onMissing={onMissing} />
    </LoadingSuspense>
  );
}

function OsUpdateDetailReader({ osUpdateId, onMissing }: Omit<OsUpdateDetailContentProps, 'loading'>) {
  if (useLoadingScope()) return <OsUpdateDetail update={null} />;
  return <OsUpdateDetailQuery osUpdateId={osUpdateId} onMissing={onMissing} />;
}

function OsUpdateDetailQuery({ osUpdateId, onMissing }: Omit<OsUpdateDetailContentProps, 'loading'>) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<OsUpdateDetailContentQueryType>(
    osUpdateDetailContentQuery,
    { id: osUpdateId },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  const missing = !data.osUpdate;
  useEffect(() => {
    onMissing(missing);
  }, [missing, onMissing]);
  // Read only for the exploited notice, and before the page is shown: the notice says who still needs an install.
  const exploited = Boolean(data.osUpdate?.exploited && data.osUpdate.pendingDeviceCount > 0);
  const restarts = useRestartPendingCount(osUpdateId, exploited);
  useRevealPart(OS_UPDATE_REVEAL.update, true);
  useRevealPart(OS_UPDATE_REVEAL.restarts, !restarts.isLoading);
  // A missing update is not held: the devices it would wait for go with it.
  if (useRevealHeld() && !missing) {
    return (
      <LoadingWhen loading>
        <OsUpdateDetail update={null} />
      </LoadingWhen>
    );
  }
  if (!data.osUpdate) {
    return (
      <>
        <OsUpdateDetail update={null} missing />
        <NotFoundError message="Update not found" />
      </>
    );
  }
  return <OsUpdateDetail update={data.osUpdate} restartPendingCount={restarts.count} />;
}
