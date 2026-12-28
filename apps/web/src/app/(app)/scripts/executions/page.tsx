'use client';

import { LoadError } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useSearchParams } from 'next/navigation';
import { ContentErrorBoundary } from '@/app/components/shared';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { loadErrorProps } from '@/lib/query-state';
import { routes } from '@/lib/routes';
import {
  EXECUTION_DETAILS_TITLE,
  ScriptExecutionDetailsView,
} from '../script/components/script-execution-details-view';

/** The view's own page padding, its failed state's too. */
const PAGE_CLASS = 'px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]';

export default function ScriptExecutionDetailsPage() {
  const id = useSearchParams().get('id') ?? '';
  return (
    <ContentErrorBoundary
      // An execution that could not be read: the error under the page's title, so the header keeps its section and
      // crumb (CU-17tkuw6egnj). Its script is not known, so Back's way out is the scripts list.
      fallback={(retry, { isOffline }) => (
        <PageLoadFailure title={EXECUTION_DETAILS_TITLE} listHref={routes.scripts.list} className={PAGE_CLASS}>
          <LoadError {...loadErrorProps(isOffline, "Couldn't load this execution.", retry)} />
        </PageLoadFailure>
      )}
    >
      <ScriptExecutionDetailsView executionId={id} />
    </ContentErrorBoundary>
  );
}
