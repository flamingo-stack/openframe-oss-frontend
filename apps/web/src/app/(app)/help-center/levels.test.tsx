/**
 * Where every Help Center page sits. The table's type holds that each route has levels; here, that each page file hands
 * the ones of its own route to the lib's page, and that a list is named as its own page is.
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { OPENFRAME_DEV_SECTIONS } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import BugFixesAndEnhancementsRoute from './bug-fixes-and-enhancements/page';
import SecurityCveRoute from './cves/detail/page';
import FaqsRoute from './faqs/page';
import KnowledgeBaseDocPage from './knowledge-base/[...path]/page';
import KnowledgeBasePage from './knowledge-base/page';
import LegalPage from './legal/[docType]/page';
import { HELP_CENTER_LEVELS } from './levels';
import OnboardingGuideDetailRoute from './onboarding-guides/detail/page';
import OnboardingGuidesCatalogRoute from './onboarding-guides/page';
import ReleaseDetailRoute from './releases/detail/page';
import ReleasesRoute from './releases/page';
import RoadmapRoute from './roadmap/page';
import SecurityStoryRoute from './stories/detail/page';
import SecurityStoriesRoute from './stories/page';
import TicketsPage from './tickets/page';
import TrustCenterRoute from './trust-center/page';

const seen = vi.hoisted(() => ({ breadcrumbs: undefined as unknown }));
const libPage = vi.hoisted(() => (props: { breadcrumbs?: unknown }) => {
  seen.breadcrumbs = props.breadcrumbs;
  return null;
});

vi.mock('next/navigation', async importOriginal => ({
  ...(await importOriginal<object>()),
  useSearchParams: () => new URLSearchParams('slug=one'),
  useParams: () => ({ docType: 'privacy' }),
}));
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).allowedBut(new Set()),
);
// The barrel reaches the Relay queries, which only the app's build compiles.
vi.mock('@/app/components/shared', () => ({ NO_ITEMS: [] }));
vi.mock('@flamingo-stack/openframe-frontend-core/components/help-center-pages', () => ({
  DeliveryPage: libPage,
  FaqDocumentPage: libPage,
  OnboardingGuidesCatalogPage: libPage,
  ProductReleasesListPage: libPage,
  RoadmapPage: libPage,
  SecurityStoriesListPage: libPage,
  SecurityStoryCvePage: libPage,
  SecurityStoryDetailPage: libPage,
  TrustCenterPage: libPage,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/docs', () => ({ DocsHubPage: libPage }));
vi.mock('@flamingo-stack/openframe-frontend-core/components/onboarding-guides', () => ({
  OnboardingGuideDetailView: libPage,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/tickets', () => ({ HelpCenterList: libPage }));
vi.mock('@flamingo-stack/openframe-frontend-core/components', async importOriginal => ({
  ...(await importOriginal<object>()),
  LegalDocumentPage: libPage,
  ReleaseDetailPage: libPage,
}));

/** A page's file, by its folder: its route's name, and the page as it is drawn. */
const PAGES: Record<string, { route: keyof typeof HELP_CENTER_LEVELS; page: ReactNode | Promise<ReactNode> }> = {
  'bug-fixes-and-enhancements': { route: 'bugFixesAndEnhancements', page: <BugFixesAndEnhancementsRoute /> },
  'cves/detail': { route: 'securityCve', page: <SecurityCveRoute /> },
  faqs: { route: 'faqs', page: <FaqsRoute /> },
  'knowledge-base': { route: 'knowledgeBase', page: <KnowledgeBasePage /> },
  'knowledge-base/[...path]': {
    route: 'knowledgeBaseDoc',
    page: KnowledgeBaseDocPage({ params: Promise.resolve({ path: ['setup', 'intro.md'] }) }),
  },
  'legal/[docType]': { route: 'legal', page: <LegalPage /> },
  'onboarding-guides': { route: 'onboardingGuides', page: <OnboardingGuidesCatalogRoute /> },
  'onboarding-guides/detail': { route: 'onboardingGuide', page: <OnboardingGuideDetailRoute /> },
  releases: { route: 'releases', page: <ReleasesRoute /> },
  'releases/detail': { route: 'release', page: <ReleaseDetailRoute /> },
  roadmap: { route: 'roadmap', page: <RoadmapRoute /> },
  stories: { route: 'securityStories', page: <SecurityStoriesRoute /> },
  'stories/detail': { route: 'securityStory', page: <SecurityStoryRoute /> },
  tickets: { route: 'tickets', page: <TicketsPage /> },
  'trust-center': { route: 'trustCenter', page: <TrustCenterRoute /> },
};

/** Every folder of the Help Center that is a page, its own front page aside. */
function pageFolders(folder = ''): string[] {
  return readdirSync(join(__dirname, folder), { withFileTypes: true }).flatMap(entry => {
    if (entry.isDirectory()) return pageFolders(folder ? `${folder}/${entry.name}` : entry.name);
    return entry.name === 'page.tsx' && folder ? [folder] : [];
  });
}

let root: Root;

beforeEach(() => {
  seen.breadcrumbs = undefined;
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
});

it('every page of the Help Center, and every route, is one of these', () => {
  expect(Object.keys(PAGES).sort()).toEqual(pageFolders().sort());
  expect(
    Object.values(PAGES)
      .map(({ route }) => route)
      .sort(),
  ).toEqual(Object.keys(HELP_CENTER_LEVELS).sort());
});

it.each(Object.entries(PAGES))('%s hands its own levels to the page', async (_folder, { route, page }) => {
  const element = await page;
  act(() => root.render(element));
  expect(seen.breadcrumbs).toBe(HELP_CENTER_LEVELS[route]);
});

it('a record is under its list, named as the list titles itself', () => {
  expect(HELP_CENTER_LEVELS.release).toEqual([
    { label: OPENFRAME_DEV_SECTIONS.releases.hero.title, href: '/help-center/releases' },
  ]);
  expect(HELP_CENTER_LEVELS.onboardingGuide).toEqual([
    { label: OPENFRAME_DEV_SECTIONS.onboarding.hero.title, href: '/help-center/onboarding-guides' },
  ]);
  const stories = [{ label: 'Security Stories', href: '/help-center/stories' }];
  expect(HELP_CENTER_LEVELS.securityStory).toEqual(stories);
  expect(HELP_CENTER_LEVELS.securityCve).toEqual(stories);
});
