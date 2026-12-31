import type { PageBreadcrumbParent } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { routes } from '@/lib/routes';

/**
 * The list a Help Center record's page sits under, for the header's breadcrumbs ("Help Center / Product Releases /
 * v1.2"), named as the list's own page titles itself.
 */
export const RELEASES_LEVEL: readonly PageBreadcrumbParent[] = [
  { label: 'Product Releases', href: routes.helpCenter.releases },
];
export const GUIDES_LEVEL: readonly PageBreadcrumbParent[] = [
  { label: 'Getting Started', href: routes.helpCenter.onboardingGuides },
];
/** A story's page and a CVE's. */
export const SECURITY_STORIES_LEVEL: readonly PageBreadcrumbParent[] = [
  { label: 'Security Stories', href: routes.helpCenter.securityStories },
];
