'use client';

import { NotFoundError } from '@flamingo-stack/openframe-frontend-core';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { LoadError, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { softwareAutoUpdateViewQuery as SoftwareAutoUpdateViewQueryType } from '@/__generated__/softwareAutoUpdateViewQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { loadErrorProps } from '@/lib/query-state';
import { routes } from '@/lib/routes';
import {
  AUTO_UPDATE_PAGE_CLASS,
  AUTO_UPDATE_TITLE,
  type SoftwareAutoUpdateTitle,
  SoftwareAutoUpdateForm,
} from './software-auto-update-form';

const softwareAutoUpdateViewQuery = graphql`
  query softwareAutoUpdateViewQuery($id: ID!) {
    software(id: $id) {
      id
      name
      os
    }
    softwareAutoUpdatePolicy(softwareId: $id) {
      ...softwareAutoUpdateForm_policy
    }
  }
`;

/**
 * One title's Auto-update settings (design 1569:1890): whether new versions are installed as they come out, what an
 * update does where the app is open, and on which devices. Read first, the form is drawn meanwhile with its controls
 * locked. Settings that could not be read are an error under the page's title, with Back.
 */
export function SoftwareAutoUpdateView({ softwareId, loading = false }: { softwareId: string; loading?: boolean }) {
  return (
    <ContentErrorBoundary
      label="SoftwareAutoUpdate"
      resetKey={softwareId}
      fallback={(retry, { isOffline }) => (
        <PageLoadFailure title={AUTO_UPDATE_TITLE} listHref={routes.software.list} className={AUTO_UPDATE_PAGE_CLASS}>
          <LoadError {...loadErrorProps(isOffline, "Couldn't load the auto-update settings.", retry)} />
        </PageLoadFailure>
      )}
    >
      <SoftwareAutoUpdateBody softwareId={softwareId} loading={loading} />
    </ContentErrorBoundary>
  );
}

function SoftwareAutoUpdateBody({ softwareId, loading }: { softwareId: string; loading: boolean }) {
  return (
    <LoadingSuspense live gated={loading} label="Loading auto-update">
      <SoftwareAutoUpdateReader softwareId={softwareId} />
    </LoadingSuspense>
  );
}

function SoftwareAutoUpdateReader({ softwareId }: { softwareId: string }) {
  if (useLoadingScope()) {
    return <SoftwareAutoUpdateForm softwareId={softwareId} title={null} os={null} loading />;
  }
  return <SoftwareAutoUpdateQuery softwareId={softwareId} />;
}

function SoftwareAutoUpdateQuery({ softwareId }: { softwareId: string }) {
  const retryKey = useRetryKey();
  const { software, softwareAutoUpdatePolicy } = useLazyLoadQuery<SoftwareAutoUpdateViewQueryType>(
    softwareAutoUpdateViewQuery,
    { id: softwareId },
    // The saved policy refreshed on every visit (another tab may have changed it); a cached one draws meanwhile.
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  // A title that is not there: the error under the page's own title, so the header keeps its section and crumb
  // (CU-17tkuw6egnj). Back falls back to the list, since the title's page is missing too.
  if (!software) {
    return (
      <PageLoadFailure title={AUTO_UPDATE_TITLE} listHref={routes.software.list} className={AUTO_UPDATE_PAGE_CLASS}>
        <NotFoundError message="Software not found" />
      </PageLoadFailure>
    );
  }
  const title: SoftwareAutoUpdateTitle = { name: software.name, policy: softwareAutoUpdatePolicy };
  return <SoftwareAutoUpdateForm softwareId={software.id} title={title} os={software.os ?? null} />;
}
