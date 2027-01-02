'use client';

import {
  SecurityStoryDetailPage,
  type SecurityStoryHostFacts,
} from '@flamingo-stack/openframe-frontend-core/components/help-center-pages';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useSearchParams } from 'next/navigation';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { useMingoHidden } from '@/app/hooks/use-mingo-access';
import { needsPermissionReason } from '@/lib/access';
import { routes } from '@/lib/routes';
import { EP } from '../../endpoints';
import { HELP_CENTER_LEVELS } from '../../levels';

/**
 * OpenFrame's own facts for a story. Mingo is here, so the Fix button writes the story's command in a new chat's
 * message box, not sent: the person reads it and decides, as with "Fix with Mingo" on an incident. The library always
 * draws the button (without `runInMingo` it offers to try OpenFrame), so for a person without Mingo it says why it
 * opens nothing.
 */
function useStoryHost(): SecurityStoryHostFacts {
  const { toast } = useToast();
  const noMingo = useMingoHidden();
  return {
    runInMingo: command => {
      if (noMingo) toast({ title: needsPermissionReason('MINGO_VIEW'), variant: 'info' });
      else useMingoLauncherStore.getState().draftToMingo({ text: command });
    },
    cveHref: routes.helpCenter.securityCve,
  };
}

/** One security story. The slug is a query param: stories are CMS content, which a static export cannot prerender. */
export default function SecurityStoryRoute() {
  const host = useStoryHost();
  const slug = useSearchParams().get('slug') ?? '';
  return (
    <SecurityStoryDetailPage
      shell={false}
      slug={slug}
      endpoint={EP.securityStories}
      host={host}
      breadcrumbs={HELP_CENTER_LEVELS.securityStory}
    />
  );
}
