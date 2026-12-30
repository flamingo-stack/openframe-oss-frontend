'use client';

import { SecurityStoriesListPage } from '@flamingo-stack/openframe-frontend-core/components/help-center-pages';
import { EP, HELP_CENTER_BASE } from '../endpoints';

/** OpenSec's security stories: the lib's list page. A card opens the in-app story (`own-page.ts`). */
export default function SecurityStoriesRoute() {
  return (
    <SecurityStoriesListPage
      shell={false}
      storiesEndpoint={EP.securityStories}
      backButton={{ label: 'Back to Help Center', href: HELP_CENTER_BASE }}
    />
  );
}
