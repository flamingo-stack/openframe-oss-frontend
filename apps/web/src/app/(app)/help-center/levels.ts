import type { PageBreadcrumbParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { routes } from '@/lib/routes';

type Levels = readonly PageBreadcrumbParent[];

/** A page right under the Help Center: "Help Center / Development Roadmap". */
const UNDER_HELP_CENTER: Levels = [];
const RELEASES: Levels = [{ label: 'Product Releases', href: routes.helpCenter.releases }];
const GUIDES: Levels = [{ label: 'Getting Started', href: routes.helpCenter.onboardingGuides }];
const SECURITY_STORIES: Levels = [{ label: 'Security Stories', href: routes.helpCenter.securityStories }];

/**
 * The levels between the Help Center and each of its pages, for the header's breadcrumbs ("Help Center / Product
 * Releases / v1.2"). Every page of `routes.helpCenter` is here, so a page added there does not compile until it says
 * where it sits; the pages take their `breadcrumbs` from here and never write a list of their own.
 */
export const HELP_CENTER_LEVELS: Readonly<Record<Exclude<keyof typeof routes.helpCenter, 'root'>, Levels>> = {
  onboardingGuides: UNDER_HELP_CENTER,
  onboardingGuide: GUIDES,
  roadmap: UNDER_HELP_CENTER,
  releases: UNDER_HELP_CENTER,
  release: RELEASES,
  securityStories: UNDER_HELP_CENTER,
  securityStory: SECURITY_STORIES,
  securityCve: SECURITY_STORIES,
  bugFixesAndEnhancements: UNDER_HELP_CENTER,
  tickets: UNDER_HELP_CENTER,
  faqs: UNDER_HELP_CENTER,
  trustCenter: UNDER_HELP_CENTER,
  knowledgeBase: UNDER_HELP_CENTER,
  // The lib's viewer adds the Knowledge Base and the document's folders under these itself.
  knowledgeBaseDoc: UNDER_HELP_CENTER,
  legal: UNDER_HELP_CENTER,
};
