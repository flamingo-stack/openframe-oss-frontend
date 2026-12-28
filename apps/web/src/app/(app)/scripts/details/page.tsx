'use client';

import { LoadError } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useSearchParams } from 'next/navigation';
import { ContentErrorBoundary } from '@/app/components/shared';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { loadErrorProps } from '@/lib/query-state';
import { routes } from '@/lib/routes';
import { SCRIPT_DETAILS_TITLE } from '../script/components/script-details-title';
import { ScriptDetailsView } from '../script/components/script-details-view';

/** The view's own page padding, its failed state's too. */
const PAGE_CLASS = 'px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]';

export default function ScriptDetailsPage() {
  const id = useSearchParams().get('id') ?? '';
  return (
    <ContentErrorBoundary
      // Another record's address (Back, Forward) clears a failed read on its own, with no Try Again (CU-17tkuw6fp20).
      resetKey={id}
      // A script that could not be read: the error under the page's title, so the header keeps its section and crumb
      // (CU-17tkuw6egnj). Whether it is archived is not known, so Back's way out is the scripts list.
      fallback={(retry, { isOffline }) => (
        <PageLoadFailure title={SCRIPT_DETAILS_TITLE} listHref={routes.scripts.list} className={PAGE_CLASS}>
          <LoadError {...loadErrorProps(isOffline, "Couldn't load this script.", retry)} />
        </PageLoadFailure>
      )}
    >
      <ScriptDetailsView scriptId={id} />
    </ContentErrorBoundary>
  );
}
