'use client';

/**
 * OpenframeChatRuntimeProvider — supplies the `ChatRuntime` context the
 * lib's `<EmbeddableChat>` requires. Openframe-frontend exposes BOTH
 * Mingo (NATS, openframe backend) and Guide (SSE, MPH backend via the
 * `/content` proxy) modes through the in-panel toggle. The endpoint URLs
 * below cover both transports:
 *
 *   - Mingo callbacks live in `MingoEmbeddableChatEntry` and don't touch
 *     this runtime — they call `apiClient` against `/chat/*` directly.
 *   - Guide reads its endpoint URLs FROM this runtime. Each Guide path
 *     is prefixed with `/content/`; the openframe-frontend Next.js layer
 *     reverse-proxies that prefix to the MPH origin so neither the lib
 *     nor the host page learns the upstream MPH URL.
 *
 * Navigation is `mode: 'host'` — IDENTICAL to MPH's `HubRuntimeProvider`
 * (hub.openframe.ai). openframe-frontend hosts its own copy of the content the
 * chat cites (the `openframe-docs` knowledge base at `/help-center/knowledge-base`,
 * plus tickets / FAQ / releases / roadmap under `/help-center`), so it behaves as
 * the content HOST, not a cross-origin embedder. In host mode the lib leaves
 * relative hrefs untouched (they resolve against OUR origin) and defers the
 * new-tab decision to `navigation.decideNewTab`. Concretely, mirroring the hub:
 *   - `navigate`   — in-page doc-tree swap (`useDocNavigation`) → same-origin
 *                    `router.push` (with same-page-hash smoothing) → false for
 *                    cross-origin (lib opens externally).
 *   - `decideNewTab` — lib's `decideNewTab` with our `source`: same-platform /
 *                    same-origin → same tab; cross-platform / cross-origin → new tab.
 * Result: `openframe-docs` chips / cards / search results soft-nav in-app on OUR
 * origin (just like they stay on hub.openframe.ai on the hub); genuinely external
 * content (blog / podcasts / …), emitted by `composeContentUrl` as absolute hub
 * URLs, still opens in a new tab on the hub.
 */

import { EntityIcon } from '@flamingo-stack/openframe-frontend-core/components';
import {
  isCrossOriginUrl,
  decideNewTab as libDecideNewTab,
  newTabFeatures,
  stripSameOriginToPath,
  useEmptyStateConfig,
} from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useDocNavigation } from '@flamingo-stack/openframe-frontend-core/components/docs';
import {
  type AssistantOpenRequest,
  type AssistantRuntime,
  AssistantRuntimeContext,
  PageTopicsProvider,
  type ChatRuntime,
  ChatRuntimeContext,
} from '@flamingo-stack/openframe-frontend-core/contexts';
import {
  buildListUrl as buildEntityCardListUrl,
  navigateSamePageHash,
} from '@flamingo-stack/openframe-frontend-core/utils';
import { useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useMemo } from 'react';
import { CONTENT_ORIGIN, IMAGE_PROXY_SKIP_DOMAINS, STORAGE_ORIGIN } from '@/app/(app)/help-center/endpoints';
/**
 * Content-href seam for openframe. The type→route map is shared with the Help
 * Center pages (single source of truth in `help-center-content-href.ts`): every
 * type openframe hosts in-app — the slugged ones (product release / onboarding
 * guide) and the ones routed by explicit override (roadmap / delivery / HubSpot
 * tickets / FAQ) — resolves to a `/help-center/...` same-origin URL, so
 * host-mode nav recognizes them as in-app and soft-navs there instead of
 * bouncing the card out to the hub. Every other type (blog / podcast /
 * case-study / …) still opens OUT to its RAG-authoritative `externalUrl` on
 * the content hub.
 */
import { useOpenframeContentUrl } from '@/app/(app)/help-center/help-center-content-href';
import { opensecInAppHref } from '@/app/(app)/help-center/opensec-in-app-href';
import { OpenPageRecord } from '@/app/(app)/mingo/context/open-page-record';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';
import { useAuthSession } from '@/app/(auth)/auth/hooks/use-auth-session';
import { useManhattanCentreStore } from '@/app/components/manhattan-shell/manhattan-centre-store';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { useSameWindowLinks } from '@/app/hooks/use-same-window-links';
import { ASSISTANT_AGENT_SLUG } from '@/lib/assistant-agent';
import { routes } from '@/lib/routes';

/** Stable source identifier used for localStorage namespacing inside the
 *  lib (`mingo-chat-openframe-v1` keys). Must not change between
 *  deployments or users lose their local Guide history. Openframe is
 *  Mingo-only today, so the source value is more of a namespace label
 *  than a content discriminator. */
const CHAT_SOURCE = 'openframe' as const;

/**
 * How an "ask" surface opens this app's chat: the launcher store every other
 * entry point uses. A question is sent in a new chat (`sendToMingo`); the launcher
 * alone lands on a new chat on Mingo's home.
 */
function openMingo({ prompt, playbook }: AssistantOpenRequest): void {
  const launcher = useMingoLauncherStore.getState();
  if (prompt) launcher.sendToMingo(prompt, playbook);
  else launcher.startNewChat();
}

export function OpenframeChatRuntimeProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  // In-app doc-tree swap bridge: the same hook the hub wires into `navigate`,
  // its provider mounted by the app layout. When a knowledge-base viewer is on the
  // page it swaps the doc in place; otherwise it finds no navigator, returns false
  // and we `router.push` instead.
  const docNav = useDocNavigation();
  // An answer may write a story's or a CVE's address on opensec.ai as an ordinary link. While this workspace has those
  // pages (`opensec`), such a link opens the page here. Both callbacks below ask, so the tab and the target agree.
  const hasOpensec = useFeatureFlag('opensec');

  // Host-mode navigation callbacks — mirror MPH's `HubRuntimeProvider` so the
  // `openframe-docs` chips / cards / search results navigate identically here.
  const navigate = useCallback<NonNullable<ChatRuntime['navigation']['navigate']>>(
    ({ href: linkHref, path }) => {
      const href = (hasOpensec && opensecInAppHref(linkHref)) || linkHref;
      const target = stripSameOriginToPath(href);
      // 1. In-page doc-tree swap when the link (`path`, else the address) is a document of a mounted viewer. An address
      //    with a fragment or a query names a place the swap would lose (it opens the document at its top), so it goes
      //    to the router.
      //    Manhattan v2: the swapped document comes on screen too, as a routed page does below.
      if (path != null ? docNav.navigate(path) : !/[?#]/.test(target) && docNav.navigate(target)) {
        useManhattanCentreStore.getState().requestLinkedPage();
        return true;
      }
      // 2. Same-origin URL → soft-nav (hash targets get the smooth same-page tween
      //    + synthetic `hashchange` so FAQ auto-expand / scroll-to-hash still fire).
      if (!isCrossOriginUrl(href)) {
        // Manhattan v2: the page a chat link leads to comes on screen, even when the chat covers
        // it and the link is to the page already behind it, which navigates nowhere (no-op
        // without the v2 centre).
        useManhattanCentreStore.getState().requestLinkedPage();
        if (navigateSamePageHash(target)) return true;
        router.push(target);
        return true;
      }
      // 3. Cross-origin → let the lib open it (new tab).
      return false;
    },
    [router, docNav, hasOpensec],
  );

  // New-tab decision is purely ORIGIN-based, and deliberately drops the incoming
  // `targetPlatform`. Our `composeContentUrl` emits in-app content as RELATIVE
  // hrefs (`isCrossOriginUrl` → false → same tab, soft-nav on our origin) and
  // hub content as ABSOLUTE URLs (→ true → new tab). We must NOT feed
  // `targetPlatform` into the lib rule: the RAG tags every openframe row
  // `targetPlatform: 'openframe'` (== our `source`), which the lib's platform
  // branch reads as "same app → same tab" — even for hub content we don't host
  // (webinar / blog / …). That flipped a hub webinar URL to same-tab, so the click
  // handler stripped its origin and `router.push`ed `/webinars/<id>` → 404 on our
  // origin. Passing `targetPlatform: null` forces the lib onto its origin-compare
  // fallback, which is exactly right once in-app=relative / hub=absolute holds.
  const decideNewTab = useCallback<NonNullable<ChatRuntime['navigation']['decideNewTab']>>(
    ({ href }) =>
      !(hasOpensec && opensecInAppHref(href)) &&
      libDecideNewTab({ href, targetPlatform: null, currentSource: CHAT_SOURCE }),
    [hasOpensec],
  );

  // How a link the rule above sent to a "new tab" actually opens. The lib's
  // default is `window.open(href, '_blank')`, which the mobile shell's WebView drops
  // on the floor — the link is a dead click there. Same window instead wherever
  // that is the case (`useSameWindowLinks`); in that shell an off-origin
  // `location.assign` is handed to the system browser, so external content still
  // leaves the app rather than replacing it. The desktop shell is the reverse: it
  // sends the `window.open` to the system browser.
  //
  // Only ever fed CROSS-ORIGIN hrefs: `decideNewTab` above is origin-based (an
  // OpenSec page we have counts as ours), so everything on our origin already resolves to `navigate` (a `router.push`).
  // Synchronous, as the runtime requires — a deferred `window.open` is a blocked
  // popup on Safari.
  const sameWindow = useSameWindowLinks();
  const composeContentUrl = useOpenframeContentUrl();
  const openExternal = useCallback<NonNullable<ChatRuntime['navigation']['openExternal']>>(
    href => {
      if (sameWindow) window.location.assign(href);
      else window.open(href, '_blank', newTabFeatures(href));
    },
    [sameWindow],
  );

  const runtime = useMemo<ChatRuntime>(() => {
    // On the WEB, Guide-mode endpoints are SAME-ORIGIN relative `/content/*`
    // paths. The lib's `embedAuthedFetch` rejects cross-origin URLs in
    // production builds (bearer + cookies must not leak across origins);
    // keeping these relative means the browser always calls the page origin
    // and the guard passes in every build. The Next.js `rewrites()` (see
    // `next.config.mjs`) forwards `/content/*` to the tenant gateway, and in
    // a same-origin production deployment the platform reverse proxy answers
    // it before Next does. In the NATIVE SHELL neither exists (static export
    // on `capacitor://localhost`), so `CONTENT_ORIGIN` absolutizes the base
    // to the tenant gateway — the origin the auth adapter's `allowedOrigins`
    // (`lib/embed-auth-adapter.ts`) sanctions for the guard. Same split as `help-center/endpoints.ts`.
    const contentBase = `${CONTENT_ORIGIN}/content`;
    const content = (path: string): string => `${contentBase}${path}`;

    return {
      endpoints: {
        // Upstream paths verified live against the deployed instance
        // (2026-05-29 endpoint table).
        chatStreamUrl: content('/api/chat'),
        // Help Center ticket agent endpoints — proxied under `/content` like
        // every other endpoint, so they route through the existing `/content/*`
        // rewrite (dev) + platform reverse-proxy (prod). No bare `/api/chat/agent/*`
        // hatch needed.
        findTicketUrl: content('/api/chat/agent/find-ticket'),
        ticketActionUrl: content('/api/chat/agent/ticket-action'),
        listEngagementsUrl: content('/api/chat/agent/list-engagements'),
        // Ticket live stream + read-receipt endpoints (TicketLiveProvider)
        // — same `/content` proxying as the three above. The stream is a
        // long-lived GET SSE response; the lib's fetch-based reader
        // carries the bearer via the embed auth adapter. The unread
        // summary has NO endpoint — it arrives as `ticket-summary`
        // frames on the stream and in ticket-read responses.
        ticketStreamUrl: content('/api/tickets/stream'),
        ticketReadUrl: content('/api/tickets/read'),
        commandsUrl: content('/api/chat/commands'),
        // Per-platform empty-state config (greeting + try-asking quick-action
        // chips + RAG-source filter), admin-edited in MPH's `/admin/chat-config`.
        // Same-origin relative `/content/*` path (see `commandsUrl`), proxied to
        // MPH. The lib fetches it at runtime because, as a cross-origin embedder,
        // we have no SSR hop to inject these as props the way MPH's in-app chat
        // does. Drives `emptyStateGreeting` + the Guide/Mingo quick-action chips.
        emptyStateUrl: content('/api/chat/empty-state'),
        // Per-AGENT public config (`/api/ai-agents/<slug>`, source-keyed on
        // `agent-<slug>`), the flat superset of the empty-state whose
        // `quickActions` are that agent's own admin-curated chips — NOT the
        // platform's. Same shape/owner as `emptyStateUrl` (both flow through
        // MPH's `resolveChatSurfaceDisplay`, one keyed by platform, the other
        // by `agent-<slug>`), and same same-origin `/content/*` proxy. Mirrors
        // flamingo.run's `aiAgentConfigUrl: (slug) => /api/ai-agents/<slug>`;
        // consumed by the "Meet Mingo" onboarding step to show the `agent-mingo`
        // agent's quick actions.
        aiAgentConfigUrl: (slug: string) => content(`/api/ai-agents/${encodeURIComponent(slug)}`),
        // RAG doc-search + relative-link resolver, read automatically by the
        // lib's doc-search surfaces (Help Center onboarding-guides catalog,
        // `<DocsHubPage>`). Without these the lib's fall-back chain lands on
        // bare `/api/docs/*` against OUR origin — a route this app doesn't
        // serve. An explicit `searchEndpoint` prop (knowledge-base page)
        // still wins over these.
        searchUrl: content('/api/search'),
        docsResolveLinkUrl: content('/api/docs/resolve-link'),
        // Fetch-mode entity cards (blog, roadmap, case study, release,
        // podcast/webinar/event, …) expand their `record://<type>/<id>`
        // markers by GETting the type's list endpoint. The lib owns the
        // non-obvious per-type URL shapes (`task_ids` vs `ids`, `pageSize`,
        // `&filter=all`, distinct paths); we just point its builder at the
        // `/content` reverse proxy so the URLs land on MPH. Returning null
        // here (the old TODO) left every such card with no URL → no fetch →
        // blank card.
        buildListUrl: (type, ids) => buildEntityCardListUrl(type, ids, contentBase),
        attachmentUploadUrl: content('/api/storage/generate-upload-url'),
        attachmentViewUrlPrefix: content('/api/storage/view/chat-attachments/'),
        // Identity endpoint = the MPH source route `app/api/auth/identity/route.ts`
        // (served at `/api/auth/identity`, proxied here under `/content`). The
        // previously used address returns the content app's
        // `/_not-found` (200 HTML) on this tenant host — verified 2026-06-15 via
        // `/help-center/tickets`: the authed GET reached MPH but matched no route,
        // so `useChatIdentity` fell back to `anon` and the signed-in ticket form
        // never showed. `/api/auth/identity` is the lib's documented hub default.
        identityUrl: content('/api/auth/identity'),
        imageProxyUrlPrefix: content('/api/image-proxy'),
        imageProxySkipDomains: IMAGE_PROXY_SKIP_DOMAINS,
        supabaseStorageOrigin: STORAGE_ORIGIN,
        // Native `<track>` VTT endpoint behind every video surface (help-center
        // release / onboarding-guide players, chat video cards, the floating
        // walkthrough card). The lib builds caption URLs off the relative hub
        // default `/api/captions/…`, which resolves against THIS app's origin —
        // a route we don't serve, so toggling CC fetched a 404 and no subtitles
        // ever rendered. Pointing it at the same `/content` proxy as every other
        // endpoint puts the tracks back on MPH.
        captionsUrlPrefix: content('/api/captions'),
      },
      navigation: {
        // Host mode — identical to MPH's `HubRuntimeProvider`. See the file
        // header + the `navigate` / `decideNewTab` callbacks defined above.
        mode: 'host',
        navigate,
        decideNewTab,
        openExternal,
        // Where this window cannot or should not open a tab (`useSameWindowLinks`), no record's menu, a card's or a
        // chip's, offers one.
        opensTabs: !sameWindow,
      },
      // Unified content-href seam (shared with Help Center pages): the hosted
      // types and the Help Center overrides soft-nav into `/help-center/...`;
      // every other type opens OUT to its hub home. See
      // `useOpenframeContentUrl`.
      composeContentUrl,
      source: CHAT_SOURCE,
    };
    // `navigate` / `decideNewTab` / `openExternal` / `sameWindow` / `composeContentUrl` are the only reactive deps.
    // The first two and the last change once, when the flags answer; the middle two only on a
    // resize across the md breakpoint, so the runtime object is rebuilt
    // about as often as never.
  }, [navigate, decideNewTab, openExternal, sameWindow, composeContentUrl]);

  // The lib's "ask" surfaces (the "Ask Mingo" card beside a FAQ) read the SAME
  // runtime configuration through its assistant context: whether this app's chat
  // can open, who the assistant is, where its questions come from and how the
  // chat is opened. Nothing is typed:
  //   - `available`: the composer dock is mounted (an unlocked workspace on a SaaS
  //     tenant), so a card never offers a chat that cannot open;
  //   - name and glyph: the server's (see below; both requests are the ones the
  //     chat panel and the "Meet Mingo" step make, cached per URL). With no name
  //     the lib renders no card;
  //   - `askPromptsUrl`: the hub chat's quick actions ("Ask Mingo" questions),
  //     picked by the topic each surface passes;
  //   - `open`: `openMingo` below, this app's own launcher.
  const chatCanOpen = useMingoLauncherStore(state => state.dockMounted);
  // Identity, from the SERVER, in the hub's own order: the platform's chat
  // identity an admin set in chat config (`emptyStateUrl`, the request the chat
  // panel makes), else the Mingo agent's published one (`aiAgentConfigUrl`),
  // read only once the platform is known to have none.
  // Read once the session is in place, like everything else the shell reads:
  // before it the request is refused (a dev-ticket landing mounts this provider
  // before the ticket is exchanged).
  const { isReady: sessionResolved, isAuthenticated } = useAuthSession();
  const sessionReady = sessionResolved && isAuthenticated;
  const { config: platformConfig, loaded: platformLoaded } = useEmptyStateConfig(runtime.endpoints.emptyStateUrl, {
    enabled: sessionReady,
    forPageRecord: false,
  });
  const agentConfigUrl = runtime.endpoints.aiAgentConfigUrl?.(ASSISTANT_AGENT_SLUG);
  const needsAgent = sessionReady && platformLoaded && (!platformConfig.name || !platformConfig.icon);
  const { config: agentConfig } = useEmptyStateConfig(agentConfigUrl, {
    enabled: needsAgent && Boolean(agentConfigUrl),
    forPageRecord: false,
  });
  const assistantName = platformConfig.name ?? agentConfig.name ?? null;
  const assistantIcon = platformConfig.icon ?? agentConfig.icon ?? null;
  // One element per glyph, so the assistant runtime keeps one identity between renders.
  const assistantIconNode = useMemo(
    () => (assistantIcon ? <EntityIcon icon={assistantIcon} size={32} className="size-full" /> : undefined),
    [assistantIcon],
  );
  const assistant = useMemo<AssistantRuntime>(
    () => ({
      available: chatCanOpen,
      name: assistantName,
      icon: assistantIconNode,
      askPromptsUrl: `${CONTENT_ORIGIN}/content/api/playbooks/questions`,
      open: openMingo,
    }),
    [chatCanOpen, assistantName, assistantIconNode],
  );

  return (
    <ChatRuntimeContext.Provider value={runtime}>
      <AssistantRuntimeContext.Provider value={assistant}>
        {/* A page's topic is its path, read by the lib from the address for the FAQ blocks, their ask cards and
            the chat's quick actions. The Help Center mounts the hub's pages, so a page there asks with the hub
            page's path (`/help-center/roadmap` asks `/roadmap`); every other screen asks with its own (`/devices`).
            `showTopic`: each of them prints a faint stamp, in every build (the web app and the desktop app alike),
            the hub's own rule: the page's own address (`/help-center/roadmap`), and on hover, where the Help
            Center mount makes them differ, the path to tag on the hub ("Tagged as /roadmap"). */}
        <PageTopicsProvider basePath={routes.helpCenter.root} showTopic>
          <OpenPageRecord />
          {children}
        </PageTopicsProvider>
      </AssistantRuntimeContext.Provider>
    </ChatRuntimeContext.Provider>
  );
}
