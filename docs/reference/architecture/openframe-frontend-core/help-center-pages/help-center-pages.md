# Help Center Pages

The Help Center Pages module is the page-level composition layer for public, customer-facing OpenFrame content. It packages complete page experiences instead of requiring an application to assemble layout, data loading, loading states, navigation, accessibility behavior, and error handling independently.

The module is provided by the `@flamingo-stack/openframe-frontend-core` artifact from [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/help-center-pages). In this repository, the frontend consumes that artifact through the pinned preview package version `0.0.977`.

## Purpose and Scope

Help Center Pages standardizes the following experiences:

- Delivery status, including recently completed work and active tasks.
- Desktop, mobile, and web application download options.
- Onboarding guide discovery with sections, search, and catalog navigation.
- Product release browsing with links to release details.
- Roadmap browsing and voting.
- A public trust center containing compliance, controls, documents, subprocessors, AI practices, contact, and FAQ content.

Each page is designed to be mounted in two ways:

1. As a standalone page with the shared page shell and layout enabled.
2. Inside an existing host layout with `shell={false}`, allowing the host to own the outer page container.

The page components deliberately keep deployment-specific URLs, server projections, analytics, and host-owned actions in props. This makes the library reusable across the OpenFrame frontend and other content hubs without embedding application routes or fallback content in the component package.

## Architecture Overview

```mermaid
flowchart TD
    Host["OpenFrame host application"] --> Pages["Help Center Pages"]
    Pages --> Chrome["Shared page chrome"]
    Pages --> Data["Configured API endpoints or SSR data"]
    Pages --> Content["Specialized content views"]
    Chrome --> Shell["PageShell and PageLayout"]
    Chrome --> Sections["DevSectionPage"]
    Data --> Delivery["Delivery data"]
    Data --> Downloads["DownloadsPublic data"]
    Data --> Guides["Onboarding guides and sections"]
    Data --> Releases["Product release list"]
    Data --> Roadmap["Roadmap items and votes"]
    Data --> Trust["TrustCenterPublic data"]
    Content --> DeliveryView["DeliveryLists"]
    Content --> DownloadView["Download cards and install actions"]
    Content --> GuideView["OnboardingGuidesCatalogView"]
    Content --> ReleaseView["ProductReleasesView"]
    Content --> RoadmapView["RoadmapView"]
    Content --> TrustView["Trust sections and section rail"]
```

## Page Composition Model

The page components are thin orchestration wrappers around shared views. They provide a consistent contract for page chrome and pass host configuration to the view that owns the detailed interaction.

```mermaid
flowchart LR
    Config["Host props"] --> Fetch["Self-fetch or SSR hydration"]
    Fetch --> Loading["Loading skeletons"]
    Fetch --> Loaded["Loaded specialized view"]
    Fetch --> Error["Retryable error state"]
    Loaded --> Actions["Navigation, download, request, or vote actions"]
    Loading --> Chrome["Stable page chrome"]
    Loaded --> Chrome
    Error --> Chrome
```

Common composition rules are:

- API endpoint props default to library constants or documented `/api/...` paths.
- `initialData`, `initialItems`, `initialGuides`, or `initialSections` support server-rendered hydration and can avoid a first client request.
- `shell` controls whether the component renders the standalone shell or only the content container.
- `backButton`, `title`, and `subtitle` allow a host to adapt navigation and branding without replacing the page implementation.
- `belowContent` and `beforeFaq` provide explicit extension points rather than requiring consumers to fork page markup.
- Loading and error states remain inside the page boundary, so the host receives a complete experience.

## Page Components

### Delivery Page

`DeliveryPage` composes `DevSectionPage` with `DeliveryLists`. It presents two server-backed task buckets:

- Recently completed work, configured with `completedEndpoint`.
- Active or in-progress work, configured with `inProgressEndpoint`.

The host can customize the page title, subtitle, back navigation, shell behavior, and optional content below the lists. The component itself does not own task data or invent a delivery route.

Source: [delivery-page.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/help-center-pages/delivery-page.tsx)

### Download Apps Page

`DownloadAppsPage` adapts its UI to a `DownloadsPublic` server projection. It can display:

- Desktop installer cards grouped by operating system.
- Multiple installer architectures without hiding them behind tabs.
- Package-manager commands with copy actions.
- Minimum operating-system requirements.
- Mobile App Store and Google Play badges.
- A mobile install QR code only when the server supplies an install link.
- An optional host-provided web signup card.

The page does not contain installer URLs, store URLs, or a signup route. It renders only what the server response offers. `showDesktop` lets a host suppress desktop downloads when the visitor is already inside the desktop application. `openAppHref` lets the host replace a completed installer action with an “Open the app” action, while `onDownloadAction` exposes download and command-copy events for analytics.

Loading preserves the page structure with desktop and mobile skeleton cards. A missing desktop system, mobile store listing, install link, or web option is omitted from the loaded view rather than represented by a broken fallback.

Source: [download-apps-page.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/help-center-pages/download-apps-page.tsx)

### Onboarding Guides Catalog Page

`OnboardingGuidesCatalogPage` wraps `OnboardingGuidesCatalogView` with the onboarding development-section chrome. It supports both data modes:

- Self-fetch mode through `guidesEndpoint` and `sectionsEndpoint`.
- Controlled or SSR mode through `initialGuides`, `initialSections`, and `initialSection`.

`basePath` controls the route prefix used by guide cards and section selection. The catalog view owns guide search, section pills, and the guide grid, while the page component owns the surrounding page contract.

Source: [onboarding-guides-catalog-page.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/help-center-pages/onboarding-guides-catalog-page.tsx)

### Product Releases List Page

`ProductReleasesListPage` wraps `ProductReleasesView` for the releases list experience. Hosts can configure:

- The list endpoint through `releasesEndpoint`.
- A fallback detail prefix through `basePath`.
- An optional `buildCardProps` function for per-release presentation.
- SSR hydration through `initialData`.

Release card navigation prefers the runtime content URL composition supplied by the shared view. The fallback base path is used when that runtime integration is not wired.

Source: [product-releases-list-page.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/help-center-pages/product-releases-list-page.tsx)

### Roadmap Page

`RoadmapPage` composes the roadmap page chrome with `RoadmapView`. It supports separate configuration for:

- The roadmap list endpoint.
- Per-task refresh URLs after voting.
- A vote endpoint or a complete `votingOptions` override.
- SSR-hydrated roadmap items.
- Optional left-margin presentation for a full-page hub layout.

When both `voteApiEndpoint` and `votingOptions` are supplied, the complete `votingOptions` object takes precedence. This keeps simple hosts concise while allowing advanced hosts to control the full voting behavior.

Source: [roadmap-page.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/help-center-pages/roadmap-page.tsx)

### Trust Center Page

`TrustCenterPage` is the most stateful composition in the module. It presents a single anchored page rather than separate tabs, with a desktop section rail and hash-aware scrolling. Its ordered sections are derived from the trust-center data model and can include:

1. Compliance frameworks.
2. Security controls.
3. Public and gated documents.
4. Subprocessors.
5. AI and customer-data practices.
6. Security contact.
7. Frequently asked questions.

The page reads a `TrustCenterPublic` projection through `useSelfFetch`, optionally starting from `initialData`. It revalidates visible data after the configured cache period. Controls are fetched separately from the controls endpoint for category changes and debounced searches; the client renders the server response rather than filtering an incomplete local list.

Monitoring status is intentionally hydration-safe. Before hydration, the page shows a neutral checking state. After hydration, it derives monitored, paused, or not-enabled status from the synchronized timestamp and monitoring window. An open page periodically reevaluates the timestamp so a stale monitoring window becomes visible without requiring a navigation.

Gated documents use one request flow. The page opens `DocumentRequestModal`, pre-fills the security-document request message, and delegates submission to the shared contact form. Public documents receive view actions, while gated documents receive request actions. The PDF download remains a secondary status-row action rather than competing with the primary request action.

`beforeFaq` allows a host to insert full-width content before the FAQ. `attribution` controls whether the page displays the data source and last-updated line when the host already presents that information elsewhere.

Sources: [trust-center-page.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/help-center-pages/trust-center-page.tsx) and [trust-center-sections.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/help-center-pages/trust-center-sections.tsx)

## Trust Center Section Responsibilities

The section composition file keeps the page's visual vocabulary consistent by using existing shared components:

| Section | Responsibility | Primary interaction |
| --- | --- | --- |
| `AiSection` | Lists AI and customer-data practices, highlighting commitments. | Read-only rows |
| `ComplianceSection` | Shows frameworks, descriptions, monitoring status, and compliance marks. | Read-only rows |
| `ControlsSection` | Displays passing controls grouped by domain. | Domain tabs and debounced server search |
| `DocumentsSection` | Separates public documents from gated documents. | View or request actions |
| `DocumentRequestModal` | Starts the security-document access request flow. | Contact form submission |
| `SubprocessorsSection` | Shows subprocessors, purpose, location, and optional external links. | Optional external navigation |
| `ContactSection` | Provides a security-team contact action without publishing an inbox. | Contact flow |
| `TrustSection` | Supplies the common heading, lead, anchor, and scroll margin. | Hash and scroll-spy integration |

The section file also defines stable layout constants for the status row, two-column body, section column, action column, control-row height, and loading skeleton shapes. This keeps loading geometry aligned with the loaded page.

Source: [trust-center-sections.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/help-center-pages/trust-center-sections.tsx)

## Loading, Errors, and Hydration

The module follows a consistent state model:

```mermaid
stateDiagram-v2
    [*] --> Initial
    Initial --> HydratedData: SSR data available
    Initial --> Loading: No initial data
    Loading --> Loaded: Request succeeds
    Loading --> Failed: Request fails
    HydratedData --> Loaded: Client revalidation succeeds
    HydratedData --> Failed: Revalidation has no usable data
    Failed --> Loading: Retry requested
    Loaded --> Loading: Endpoint or query changes
    Loaded --> Loaded: Background revalidation
```

Important behavior:

- SSR data is treated as the initial answer, not as a separate rendering path.
- Loading skeletons use the same page sections and shared row components where possible.
- Errors are rendered with retry actions when no usable data is available.
- Existing data can remain visible while a background refresh is in progress.
- Trust-center monitoring claims wait for hydration to avoid server/client clock disagreement.
- Controls loading, empty, and error states occupy the same bounded list area to prevent layout jumps.

## Dependency Boundaries

The module is a consumer of the OpenFrame frontend core library rather than a separately published page package. Its page components assemble shared library capabilities including page layout, development-section chrome, FAQ content, loading scopes, route shims, search controls, data fetching, document and release views, roadmap voting, and trust-center types.

The frontend repository publishes the `openframe_console` application artifact, but Help Center Pages itself is supplied by the upstream `@flamingo-stack/openframe-frontend-core` package. The pinned dependency is the preview package URL recorded for the frontend build:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

## Extension Guidelines

When integrating a page:

1. Prefer SSR projection props when the host already has the data.
2. Pass the host's proxy or content endpoint explicitly when the default route is not available.
3. Use `shell={false}` only when the host already owns the page container and spacing contract.
4. Keep host-owned links, signup actions, analytics, and branding in props or slots.
5. Use `belowContent` or `beforeFaq` for additions instead of duplicating the page composition.
6. Preserve the page's loading and error paths when adding a host integration.
7. For trust-center content, treat the server projection as authoritative and do not add client-side filtering that bypasses the controls endpoint.

## Testing Fixtures

The trust-center fixture is test and story support only. It creates a fresh monitored window when called, supplies representative frameworks, controls, documents, subprocessors, AI practices, and source attribution, and defaults FAQs to an empty list so the FAQ section can be tested independently.

The fixture is excluded from the declaration build and is not part of the public runtime barrel. It should therefore be used for tests and stories, not imported as application data.

Source: [trust-center.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/help-center-pages/__fixtures__/trust-center.ts)
