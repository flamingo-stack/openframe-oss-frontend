/**
 * SINGLE SOURCE for every Help Center content endpoint — every page reads from
 * `EP`, so repointing the data source is a one-line change to `CONTENT_BASE`.
 *
 * On the WEB, `CONTENT_BASE` is RELATIVE (`/content`) — same-origin, exactly
 * like the embedded chat. The browser always calls the page origin; Next's
 * `rewrites()` (see `next.config.mjs`) forwards `/content/*` →
 * `${NEXT_PUBLIC_TENANT_HOST_URL}/content/*` SERVER-SIDE, carrying the session
 * cookie + auth headers — the SAME proven path the chat uses. This is
 * deliberately NOT an absolute cross-origin URL: a direct browser → tenant-host
 * request doesn't reliably carry the session (cross-origin cookie) and forces
 * the dev-ticket localStorage bearer + a cross-origin refresh, which is exactly
 * what 401s. Staying same-origin avoids all of that.
 *
 * In the NATIVE SHELL the page origin is `capacitor://localhost` (static
 * export, no Next server, no `rewrites()`), so a relative `/content` resolves
 * to a file that doesn't exist in the bundle. There — and ONLY there —
 * `CONTENT_ORIGIN` absolutizes every content endpoint to the tenant gateway.
 * The shell is always in bearer mode, and the app's `EmbedAuthAdapter` (`lib/embed-auth-adapter.ts`) lists
 * this origin in `allowedOrigins` so `embedAuthedFetch`'s cross-origin guard
 * sanctions it. Module-load evaluation is safe: a login that CHANGES the
 * tenant host does a full `window.location.assign` (see `NativeLoginResult.
 * tenantHostChanged`), so this module re-evaluates with the new host.
 *
 * The lib's content surfaces still fetch through `contentFetch`, which — because
 * this app registers an EmbedAuthAdapter (`lib/embed-auth-adapter.ts`) — routes through
 * `embedAuthedFetch` (bearer in dev-ticket mode + `credentials: include` +
 * 401-refresh). Same-origin keeps `embedAuthedFetch` valid in prod builds too.
 */
import type { EndpointsRuntime } from '@flamingo-stack/openframe-frontend-core/contexts';
import { DOWNLOADS_API_PATH, TRUST_CENTER_API_PATH } from '@flamingo-stack/openframe-frontend-core/types';
import { isAppShell } from '@/lib/platform';
import { routes } from '@/lib/routes';
import { runtimeEnv } from '@/lib/runtime-config';

/** `''` on the web (relative, same-origin); the tenant gateway origin in the
 *  native shell. Exported for the callers that build `/content` URLs outside `EP` (the chat runtime, the
 *  agents' identities). */
export const CONTENT_ORIGIN = isAppShell() ? runtimeEnv.tenantHostUrl() : '';

/**
 * The `/content` proxy root (no `/api` suffix). Exported for the two callers
 * that need the base rather than a finished endpoint:
 *   - `<FaqSection apiBaseUrl>`, which self-builds `/api/faqs?…` onto it;
 *   - RELATIVE hub URLs that arrive INSIDE a payload and have to be routed back
 *     through the proxy — the walkthrough video's `captionsUrl` comes as
 *     `/api/captions/…` and would otherwise resolve against the app origin.
 */
export const CONTENT_BASE = `${CONTENT_ORIGIN}/content`;
const CONTENT = `${CONTENT_BASE}/api`;

// oxlint-disable-next-line eslint-js/no-restricted-syntax -- next.config.mjs gives it its default at build time, which runtimeEnv would read as empty
const SUPABASE_HOST = process.env.NEXT_PUBLIC_SUPABASE_HOST;

/**
 * Our own Supabase storage loads directly, as on the hub: the WAF answers a proxied `?url=https://…`
 * with a 502. The exact project host, never `supabase.co`: other projects stay on the proxy.
 */
export const IMAGE_PROXY_SKIP_DOMAINS = SUPABASE_HOST ? [SUPABASE_HOST] : [];

/** Our own storage: the only site besides the app whose public pictures a chat message may show. */
export const STORAGE_ORIGIN = SUPABASE_HOST ? `https://${SUPABASE_HOST}` : undefined;

/**
 * The route prefix this whole section is mounted under.
 *
 * Also the fixed `href` target for every Help Center page's back button.
 * These pages are INTENTIONALLY left out of the app-wide "generic Back that
 * returns to the actual previous page" (`useSafeBack`) unification: they are
 * rendered by lib components (`RoadmapPage`, `FaqDocumentPage`,
 * `HelpCenterList`, …) whose `backButton` prop only accepts `{ label, href }`
 * — no `onClick`, so `useSafeBack` can't be wired in without a core-lib change.
 * The specific labels ("Back to Help Center" / "Back to releases") are kept on
 * purpose: they are accurate for this fixed destination. Switching to a lone
 * "Back" would imply history-back that these buttons don't actually perform.
 */
export const HELP_CENTER_BASE = routes.helpCenter.root;

/** Route the knowledge-base docs hub (`<DocsHubPage>`) is mounted under — base
 *  page + its `[...path]` deep-link route. Lives here (a dep-light module) so
 *  what only links there reads it without pulling the client `DocsHubPage`
 *  module into its bundle. */
export const KNOWLEDGE_BASE_ROUTE = routes.helpCenter.knowledgeBase;

export const EP = {
  // onboarding guides
  onboarding: `${CONTENT}/onboarding-guides`,
  onboardingSections: `${CONTENT}/onboarding-guides/sections`,
  onboardingBySlug: (slug: string) => `${CONTENT}/onboarding-guides/${slug}`,
  // roadmap
  roadmap: `${CONTENT}/roadmap`,
  roadmapVote: `${CONTENT}/roadmap/vote`,
  roadmapById: (id: string) => `${CONTENT}/roadmap/${id}`,
  // delivery (bug-fixes & enhancements) — `delivery` is the base route that
  // takes `?task_ids=` and returns BOTH `{ completed, inProgress }` (used by the
  // release-detail section); the two list endpoints feed the standalone page.
  delivery: `${CONTENT}/delivery`,
  deliveryCompleted: `${CONTENT}/delivery/completed`,
  deliveryInProgress: `${CONTENT}/delivery/in-progress`,
  // product releases
  productReleases: `${CONTENT}/releases`,
  productReleaseBySlug: (slug: string) => `${CONTENT}/releases/${slug}`,
  // OpenSec's security stories: the list, one story (`/<slug>`) and one CVE (`/cves/<CVE id>`); the lib's pages build the
  // last two from the base.
  securityStories: `${CONTENT}/stories`,
  // legal: one document, and the hub's list of them (one Help Center card per published document)
  legal: (docType: string) => `${CONTENT}/legal/${docType}`,
  legalDocuments: `${CONTENT}/legal`,
  // trust center (Vanta-fed public projection) — the lib owns the hub path
  // (`TRUST_CENTER_API_PATH` = `/api/trust-center`), so it is prefixed onto the
  // proxy root rather than re-spelled (same spelling as react-embedding-example).
  trustCenter: `${CONTENT_BASE}${TRUST_CENTER_API_PATH}`,
  // downloads (desktop installers + install commands), the same way: the lib owns
  // the hub path (`DOWNLOADS_API_PATH` = `/api/downloads`).
  downloads: `${CONTENT_BASE}${DOWNLOADS_API_PATH}`,
  // FAQs: the list every lib FAQ block reads (`CONTENT_ENDPOINTS.faqsUrl`), the shared pages' own blocks included.
  faqs: `${CONTENT}/faqs`,
  // Related content: what a guide, a release and a story end with (`CONTENT_ENDPOINTS.relatedContentUrl`).
  relatedContent: `${CONTENT}/related-content`,
  // Icon images: `<icons>/<name>?theme=light|dark` draws a library icon as a PNG (`CONTENT_ENDPOINTS.iconsUrl`; the lib's
  // `entityIconImages` builds the urls).
  icons: `${CONTENT}/icons`,
  // knowledge base (docs hub) — the lib `<DocsHubPage>` fetches the tree +
  // content from `…/docs/sources/<sourceId>/{structure,content}`, resolves
  // relative in-doc links via `…/docs/resolve-link`, and backs the in-source
  // search bar with `…/search`. All four proxy through `/content` to the hub:
  // the documentation's own `/api/docs/*` routes and its one `/api/search`.
  // `openframe-docs` is the public knowledge-hub source.
  docsStructure: (sourceId: string) => `${CONTENT}/docs/sources/${sourceId}/structure`,
  docsContent: (sourceId: string) => `${CONTENT}/docs/sources/${sourceId}/content`,
  docsResolveLink: `${CONTENT}/docs/resolve-link`,
  search: `${CONTENT}/search`,
  // Walkthrough video — the floating per-platform demo video (mounted app-wide
  // by `<WalkthroughVideo>`, not by a Help Center page). Public: no auth, no
  // platform param — the hub resolves the platform server-side and answers with
  // the raw body `{ walkthroughVideo }` (null when that platform has none).
  walkthroughVideo: `${CONTENT}/walkthrough-video`,
  // Curated HubSpot meeting links grouped by audience. The lib's scheduler then
  // self-builds `/api/meetings/{availability,book}` onto the same proxy base.
  meetings: `${CONTENT}/meetings`,
  // YouTube poster resolver: `<base>/<videoId>` redirects to the sharpest poster the video really has.
  youtubePoster: `${CONTENT}/youtube-poster`,
} as const;

/**
 * EndpointsRuntime for the lib's contact / access-code / announcement surfaces.
 *
 * `announcementsUrl` feeds the app shell's `<AnnouncementTopBar>` (the lib
 * `<AnnouncementBar>` self-fetches the platform's active announcement from it).
 *
 * Help Center mounts only ONE of these: the authed ticket create form, which
 * wraps the lib `<ContactForm>`. `<ContactForm>` calls `useContactSubmission`
 * (→ `useRequiredEndpointsRuntime()`) UNCONDITIONALLY at the top of render —
 * even though `HelpCenterCreateForm` supplies its OWN ticket submit. So this
 * context MUST be mounted in the subtree or the authed form throws
 * `[endpoints-runtime] hook called outside an <EndpointsRuntimeContext.Provider>`.
 *
 * `contactUrl` is never actually POSTed in the ticket flow (the ticket form's
 * custom submit handles it); these values exist to satisfy the required-context
 * contract, all on the same `/content` proxy as every other endpoint. A stable
 * module constant (not rebuilt per render) — safe to pass straight to the
 * provider with no `useMemo`.
 */
export const CONTENT_ENDPOINTS: EndpointsRuntime = {
  announcementsUrl: `${CONTENT}/announcements/active`,
  accessCode: {
    validateUrl: `${CONTENT}/validate-access-code`,
    consumeUrl: `${CONTENT}/consume-access-code`,
  },
  contactUrl: `${CONTENT}/contact`,
  // Where the Help Center's FAQs are served: every shared page (roadmap, releases, legal, …) draws its own
  // FAQ block from it, for the page's topic. No page passes anything.
  faqsUrl: EP.faqs,
  // With it, a guide, a release and a story end with their related content and FAQ, drawn by the lib as well.
  relatedContentUrl: EP.relatedContent,
  // Where a library icon is served as an image (`<base>/<name>?theme=light|dark`), for anything that shows an icon outside React.
  iconsUrl: EP.icons,
  // The YouTube player draws the sharpest poster each video has (`<base>/<videoId>`), else hqdefault.
  youtubePosterBaseUrl: EP.youtubePoster,
};
