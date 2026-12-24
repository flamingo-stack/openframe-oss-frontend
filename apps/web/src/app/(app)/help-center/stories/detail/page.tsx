'use client';

import {
  SecurityStoryDetailPage,
  type SecurityStoryHostFacts,
} from '@flamingo-stack/openframe-frontend-core/components/help-center-pages';
import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useSearchParams } from 'next/navigation';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { routes } from '@/lib/routes';
import { EP } from '../../endpoints';
import { useOpensecGate } from '../use-opensec-gate';

/**
 * OpenFrame's own facts for a story. Mingo is here, so the Fix button writes the story's command in a new chat's
 * message box, not sent: the person reads it and decides, as with "Fix with Mingo" on an incident.
 */
const STORY_HOST: SecurityStoryHostFacts = {
  runInMingo: command => useMingoLauncherStore.getState().draftToMingo({ text: command }),
  cveHref: routes.helpCenter.securityCve,
  // The checkers' pages are on the hub's sites: their names are plain text here, as a release's author is.
  checkerPages: false,
};

/** One security story. The slug is a query param: stories are CMS content, which a static export cannot prerender. */
export default function SecurityStoryRoute() {
  const gate = useOpensecGate();
  const slug = useSearchParams().get('slug') ?? '';
  return (
    <LoadingWhen loading={gate === 'loading'}>
      <SecurityStoryDetailPage
        shell={false}
        slug={slug}
        endpoint={EP.securityStories}
        host={STORY_HOST}
        backButton={{ label: 'All stories', href: routes.helpCenter.securityStories }}
      />
    </LoadingWhen>
  );
}
