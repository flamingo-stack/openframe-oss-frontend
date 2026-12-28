'use client';

import {
  SecurityStoryDetailPage,
  type SecurityStoryHostFacts,
} from '@flamingo-stack/openframe-frontend-core/components/help-center-pages';
import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useSearchParams } from 'next/navigation';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { useMingoHidden } from '@/app/hooks/use-mingo-access';
import { needsPermissionReason } from '@/lib/access';
import { routes } from '@/lib/routes';
import { EP } from '../../endpoints';
import { useOpensecGate } from '../use-opensec-gate';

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
  const gate = useOpensecGate();
  const host = useStoryHost();
  const slug = useSearchParams().get('slug') ?? '';
  return (
    <LoadingWhen loading={gate === 'loading'}>
      <SecurityStoryDetailPage
        shell={false}
        slug={slug}
        endpoint={EP.securityStories}
        host={host}
        backButton={{ label: 'All stories', href: routes.helpCenter.securityStories }}
      />
    </LoadingWhen>
  );
}
