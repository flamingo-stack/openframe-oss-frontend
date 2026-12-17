'use client';

import { NotFoundError } from '@flamingo-stack/openframe-frontend-core';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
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
export function OsUpdateDetailContent({ osUpdateId, loading }: { osUpdateId: string; loading: boolean }) {
  return (
    <LoadingSuspense live gated={loading} label="Loading the update">
      <OsUpdateDetailReader osUpdateId={osUpdateId} />
    </LoadingSuspense>
  );
}

function OsUpdateDetailReader({ osUpdateId }: { osUpdateId: string }) {
  if (useLoadingScope()) return <OsUpdateDetail update={null} />;
  return <OsUpdateDetailQuery osUpdateId={osUpdateId} />;
}

function OsUpdateDetailQuery({ osUpdateId }: { osUpdateId: string }) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<OsUpdateDetailContentQueryType>(
    osUpdateDetailContentQuery,
    { id: osUpdateId },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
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
