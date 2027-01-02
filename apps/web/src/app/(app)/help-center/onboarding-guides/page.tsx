'use client';

import { OnboardingGuidesCatalogPage } from '@flamingo-stack/openframe-frontend-core/components/help-center-pages';
import { EP, HELP_CENTER_BASE } from '../endpoints';
import { HELP_CENTER_LEVELS } from '../levels';

/**
 * Onboarding catalog — one-line mount of the lib's ready-made
 * `<OnboardingGuidesCatalogPage>` (chrome + the self-fetching catalog view with
 * its own RAG search + section pills). A card opens the
 * guide the server names, on the in-app detail route (`own-page.ts`).
 */
export default function OnboardingGuidesCatalogRoute() {
  return (
    <OnboardingGuidesCatalogPage
      shell={false}
      guidesEndpoint={EP.onboarding}
      sectionsEndpoint={EP.onboardingSections}
      basePath={`${HELP_CENTER_BASE}/onboarding-guides`}
      breadcrumbs={HELP_CENTER_LEVELS.onboardingGuides}
    />
  );
}
