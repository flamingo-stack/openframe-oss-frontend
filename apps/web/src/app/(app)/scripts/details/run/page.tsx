'use client';

import { LoadError } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useSearchParams } from 'next/navigation';
import { ContentErrorBoundary } from '@/app/components/shared';
import { PageLoadFailure } from '@/app/components/shared/page-load-failure';
import { loadErrorProps } from '@/lib/query-state';
import { routes } from '@/lib/routes';
import RunScriptView, { RUN_SCRIPT_PAGE_CLASS, RUN_SCRIPT_TITLE } from '../../script/components/run-script-view';

export default function RunScriptPage() {
  const id = useSearchParams().get('id') ?? '';

  // The view owns its Suspense boundary: while the script loads it draws itself without it.
  return (
    <ContentErrorBoundary
      // Another record's address (Back, Forward) clears a failed read on its own, with no Try Again (CU-17tkuw6fp20).
      resetKey={id}
      // A script that could not be read (an id that names no script throws, it is not a null): the error under the
      // page's title, so the header keeps its section and crumb (CU-17tkuw6f5mc). Back's way out is the scripts list.
      fallback={(retry, { isOffline }) => (
        <PageLoadFailure title={RUN_SCRIPT_TITLE} listHref={routes.scripts.list} className={RUN_SCRIPT_PAGE_CLASS}>
          <LoadError {...loadErrorProps(isOffline, "Couldn't load this script.", retry)} />
        </PageLoadFailure>
      )}
    >
      <RunScriptView scriptId={id} />
    </ContentErrorBoundary>
  );
}
