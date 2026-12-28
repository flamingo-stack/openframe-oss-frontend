'use client';

import { SecurityStoriesListPage } from '@flamingo-stack/openframe-frontend-core/components/help-center-pages';
import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { routes } from '@/lib/routes';
import { EP, HELP_CENTER_BASE } from '../endpoints';
import { useOpensecGate } from './use-opensec-gate';

/** OpenSec's security stories: the lib's list page. A card opens the in-app story (`useOpenframeContentLinks`). */
export default function SecurityStoriesRoute() {
  const gate = useOpensecGate();
  return (
    <LoadingWhen loading={gate === 'loading'}>
      <SecurityStoriesListPage
        shell={false}
        storiesEndpoint={EP.securityStories}
        basePath={routes.helpCenter.securityStories}
        backButton={{ label: 'Back to Help Center', href: HELP_CENTER_BASE }}
      />
    </LoadingWhen>
  );
}
