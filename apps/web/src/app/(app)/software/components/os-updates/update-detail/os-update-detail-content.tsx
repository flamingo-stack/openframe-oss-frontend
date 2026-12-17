'use client';

import { NotFoundError } from '@flamingo-stack/openframe-frontend-core';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useEffect } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { osUpdateDetailContentQuery as OsUpdateDetailContentQueryType } from '@/__generated__/osUpdateDetailContentQuery.graphql';
import { useRetryKey } from '@/app/components/shared';
import { OsUpdateDetail } from './os-update-detail';

const osUpdateDetailContentQuery = graphql`
  query osUpdateDetailContentQuery($id: ID!) {
    osUpdate(id: $id) {
      ...osUpdateDetail_osUpdate
    }
  }
`;

/** The update's header, notices and summary (design U2, U2c), with its own boundary. */
interface OsUpdateDetailContentProps {
  osUpdateId: string;
  loading: boolean;
  /** The id names no update: the page drops what hangs off it. */
  onMissing: () => void;
}

export function OsUpdateDetailContent({ osUpdateId, loading, onMissing }: OsUpdateDetailContentProps) {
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
    if (missing) onMissing();
  }, [missing, onMissing]);
  if (!data.osUpdate) {
    return (
      <>
        <OsUpdateDetail update={null} missing />
        <NotFoundError message="Update not found" />
      </>
    );
  }
  return <OsUpdateDetail update={data.osUpdate} />;
}
