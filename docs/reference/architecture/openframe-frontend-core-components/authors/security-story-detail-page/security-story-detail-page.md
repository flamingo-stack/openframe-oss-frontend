# Security Story Detail Page

The Security Story Detail Page is the host-neutral full-page renderer for one published security story. It is provided by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend, while the consuming host supplies deployment-specific facts such as routes, sharing policy, PDF links, and Mingo behavior.

The component can render with server-provided data, fetch a story from a configurable endpoint, or display a loading, not-found, or retryable error state. Its main content is assembled by `SecurityStoryBody`, which presents the story header, remediation steps, impact, evidence, technical details, history, action rail, and related content.

## Module Location And Ownership

- **Package:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** `openframe-frontend-core/src/components/shared/security-story/security-story-detail-page.tsx`
- **Source repository:** [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-detail-page.tsx)
- **Runtime boundary:** The component is a client component and is designed to be mounted by different hosts.
- **Data contract:** `SecurityStory` from the shared security-story types.

The module is a consumer-facing page component rather than an API service. It does not publish a separate route and does not name a site or application. The host decides which route renders it and how the supplied endpoint is implemented.

## Responsibilities

The Security Story Detail Page is responsible for:

1. Selecting the story source: `initialData` for server rendering or preview, or a client request constructed from `endpoint` and `slug`.
2. Encoding the slug before appending it to the endpoint.
3. Coordinating loading state with the shared loading scope.
4. Distinguishing a retryable load failure from a missing or unpublished story.
5. Applying the optional standalone article shell.
6. Passing host-specific facts and navigation settings to `SecurityStoryBody`.
7. Registering the loaded story with `PageRecord` when the page is a real page or can run the story in Mingo.
8. Rendering a complete loading version of the body so each section can provide its own skeleton.

It delegates story presentation to `SecurityStoryBody` and delegates the retry UI to `SecurityStoryLoadError`. It does not transform the story payload or implement story-specific data fetching beyond invoking `useSelfFetch`.

## Architecture Overview

```mermaid
flowchart TD
    Host["Host Application"] --> Page["SecurityStoryDetailPage"]
    Page --> Fetch["useSelfFetch"]
    Fetch --> Endpoint["Story Endpoint"]
    Page --> Scope["useLoadingScope"]
    Page --> Body["SecurityStoryBody"]
    Page --> Shell["ArticleDetailLayout or Page Shell"]
    Body --> Header["SecurityStoryHeader"]
    Body --> Steps["StorySteps"]
    Body --> Rail["SecurityStoryActionRail"]
    Body --> Evidence["SecurityStoryEvidenceStrip"]
    Body --> Details["StoryItDetails and StoryHistory"]
    Body --> Related["Related Content or Record Suggestions"]
    Page --> Record["PageRecord"]
```

The host supplies the boundary inputs, the page coordinates lifecycle state, and the body owns the visual composition. This separation permits the same story renderer to work in a public site, an authenticated OpenFrame surface, or a desk preview.

## Component Relationships

### SecurityStoryDetailPage

`SecurityStoryDetailPage` is the orchestration component. Its `renderShell` helper wraps every terminal state and the loaded page consistently:

- With `shell={true}`, it renders `ArticleDetailLayout` around the page.
- With `shell={false}`, it renders the host-compatible `page-shell-content` container.

The component supplies `EMPTY_SECURITY_STORY` to the body only while a loading skeleton is being rendered. A missing story is not silently converted into an empty page because the empty state is handled before the body is rendered in the non-loading path.

### SecurityStoryBody

`SecurityStoryBody` receives the resolved story and host facts. It composes:

- `SecurityStoryHeader` for identity, navigation, breadcrumbs, PDF access, and fact-check policy.
- `StorySteps` for the remediation sequence.
- `SecurityStoryActionRail` for the fix action and host-aware actions.
- `ShareBar` when sharing is allowed and the story is not withdrawn.
- `StoryAffects`, `StoryHighlights`, `StoryParagraph`, and `StoryImpact` for reader-facing explanation.
- `FixDisruptionPanel` when disruption data exists or the body is still loading.
- `SecurityStoryEvidenceStrip` for supporting sources.
- `StorySoftware` for affected software.
- `StoryItDetails` for IT-facing details and CVE links.
- `StoryHistory` for checks, corrections, and changes.
- `SecurityStoryPhoneActionBar` on hosts that do not run the story in Mingo.
- Related record suggestions by default, or host-provided `relatedContent`.

The body also keeps the action rail in view on wide layouts and uses the security-story phone-bar hook to determine when mobile actions should be visible.

### Host Facts

`SecurityStoryHostFacts` is the adapter between the reusable library component and a host application. It can provide:

- Fix-page behavior and disclosure text.
- PDF and CVE destinations.
- Fact-check policy URL.
- Sharing configuration.
- Host-specific download, source, price, and Mingo information inherited from `SecurityStoryFixHost`.

The host facts are intentionally passed as one object instead of being inferred from the current site. This keeps routing, editorial policy, and product-specific behavior outside the shared renderer.

## Rendering Lifecycle

```mermaid
flowchart TD
    Start["Component Mounts"] --> Seed{"Initial Data Provided?"}
    Seed -->|"Yes"| FetchSeed["Use Server Story as Fetch Seed"]
    Seed -->|"No"| FetchRequest["Fetch Encoded Slug from Endpoint"]
    FetchSeed --> State["Resolve Loading and Error State"]
    FetchRequest --> State
    State --> Scoped{"Loading Scope Active?"}
    Scoped -->|"Yes"| Loading["Render LoadingFallback Around Body"]
    Scoped -->|"No"| Result{"Error or Story Missing?"}
    Result -->|"Retryable Error"| LoadError["Render SecurityStoryLoadError"]
    Result -->|"Not Found or Empty"| Empty["Render EmptyState"]
    Result -->|"Story Available"| Page["Render Body and Optional PageRecord"]
    Loading --> Result
    LoadError --> Retry["Reload with useSelfFetch"]
    Retry --> State
```

### Data Selection

The default endpoint is `/api/stories`. When `slug` is present, the request URL is:

```text
${endpoint}/${encodeURIComponent(slug)}
```

When no `slug` is supplied, the fetch URL is `null`, so the component does not initiate a client request. This supports hosts that provide `initialData` or deliberately render a loading or preview state without a client-side lookup.

`initialData` is converted to the fetch seed only when it is non-null. Consequently, an explicit `null` does not become a valid story and the normal missing-story behavior remains available.

### Loading Behavior

The page is loading when either of these conditions is true:

- A surrounding `useLoadingScope` reports loading.
- `useSelfFetch` is loading and no story has been resolved yet.

During loading, the page still builds `SecurityStoryBody` using `EMPTY_SECURITY_STORY`. `LoadingFallback` wraps that body, allowing nested components to display section-level skeletons and preserving the final page structure.

### Error And Empty States

The state precedence is deliberate:

1. If there is an error that is not a not-found result, render `SecurityStoryLoadError` with a retry callback.
2. If there is an error or no story, render `EmptyState` with “Story not found”.
3. Otherwise, render the story page.

The retryable error includes the configured back action unless `backButton={false}`. The empty state uses `securityStoryBackLabel` and `securityStoryBackHref`, which default to “All stories” and `/stories`.

## Layout And Reader Flow

```mermaid
flowchart LR
    Header["Story Header"] --> Steps["How to Fix It"]
    Steps --> Affects["Who It Affects"]
    Affects --> Happened["What Happened"]
    Happened --> Cost["Impact and Cost"]
    Cost --> Disruption["Fix Disruption"]
    Disruption --> Sources["Evidence Sources"]
    Sources --> Software["Affected Software"]
    Software --> ItDetails["IT Details and CVEs"]
    ItDetails --> History["Fact-Check History"]
    History --> Related["Related Content"]
    Steps --> Rail["Sticky Action Rail"]
    Happened --> Rail
```

On large layouts, the article sections and action rail share a two-column arrangement. The action rail occupies the second column and remains sticky while the reader moves through the story. On narrow layouts, the layout collapses to one column and the phone action bar provides the mobile action surface when appropriate.

The body always presents the “who it affects” section and does not fold away the remediation steps. Optional sections are conditional on the story data, except during loading when their placeholders remain available for a stable skeleton layout.

## Input Contract

### `SecurityStoryDetailPageProps`

| Property | Type | Default | Purpose |
|---|---|---:|---|
| `host` | `SecurityStoryHostFacts` | Required | Host-specific links, policy, disclosure, sharing, and fix behavior. |
| `slug` | `string` | None | Story identifier appended to the endpoint after URL encoding. |
| `initialData` | `SecurityStory \| null` | None | Server-rendered story or desk preview data. |
| `endpoint` | `string` | `/api/stories` | Base GET endpoint for one story. |
| `backButton` | `SecurityStoryBackButton \| false` | Default back action | Controls the list-return action; `false` hides it. |
| `shell` | `boolean` | `true` | Chooses the standalone `ArticleDetailLayout` or host content container. |
| `relatedContent` | `ReactNode` | Record suggestions | Host slot rendered after the story body. |

The component requires `host` even when most host-specific options are absent. This makes host integration explicit and avoids hidden assumptions about routes or product identity.

### Story Data Used By The Page

The page accepts a `SecurityStory`, whose detail fields include:

- Audience and explanation fields: `whoAffected`, `notAffected`, `whatHappened`, and `howToFind`.
- Remediation: `steps`, `script`, `providerMessage`, and `fixDisruption`.
- Impact and affected systems: `impact`, `software`, and `itDetails`.
- Evidence and editorial provenance: `evidence`, `officialEvidence`, `stats`, `checkedBy`, `changes`, `correctionNote`, and `correctedAt`.
- Navigation and presentation metadata inherited from `SecurityStorySummary`, including the story identifier, title, status, and summary fields.

A withdrawn story is rendered as a story but is not offered through the share bar. An archived story is described by the body’s status presentation as no longer updated. These policy decisions are made at the presentation layer without changing the fetched payload.

## Page Record Integration

After loading completes, `PageRecord` is rendered only when:

- `story` exists, and
- `shell` is enabled or `host.runInMingo` is true.

Its URI is generated with `recordHref(SECURITY_STORY_DOCUMENT_TYPE, story.id)`. This exposes the currently viewed story to the surrounding record and chat infrastructure. A desk preview with no page shell does not register a page record unless the host explicitly enables Mingo execution behavior through its host facts.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Page as Security Story Detail Page
    participant Fetch as Story Endpoint
    participant Body as Security Story Body
    participant Record as Page Record
    Host->>Page: Mount with host facts and slug
    Page->>Fetch: GET encoded endpoint and slug
    Fetch-->>Page: Story or error
    Page->>Body: Render story and host configuration
    Page->>Record: Register story when shell or Mingo applies
    Body-->>Host: Render article, actions, and related content
```

## Navigation And Host Variants

The component supports three common host modes:

### Standalone Site Page

Use the default shell. Breadcrumbs are enabled by passing `breadcrumbs={shell}` to the body, and the page can expose PDF, sharing, fact-check, and CVE routes supplied by the host. The phone action bar follows the site window scroll behavior.

### OpenFrame Or Mingo Surface

A host can render without the standalone shell and can indicate that the story runs in Mingo. In this mode, the page is placed in `page-shell-content`, the surrounding application owns scrolling, and the body suppresses the standalone phone bar when Mingo is active.

### Desk Preview

A preview can provide `initialData` and omit a page shell. It can also omit sharing and route-specific links. Because no client fetch is needed when the seed is present, the preview can render the same body without requiring the public story endpoint.

## Related Content

If `relatedContent` is supplied, it is rendered after the article. If it is absent, the body falls back to `SharedRecordSuggestions` using:

- Type: `security_advisory`
- ID: the loaded story’s `id`

The slot is wrapped in a keyed fragment so server-built content can safely cross the React server-component boundary used by a host.

## Dependency Map

| Dependency | Role |
|---|---|
| `useSelfFetch` | Fetches the story and exposes loading, error, not-found, and reload state. |
| `useLoadingScope` | Extends loading behavior to nested page sections. |
| `SecurityStory` | Defines the story payload consumed by the page. |
| `SecurityStoryBody` | Renders the complete story content and responsive reader flow. |
| `SecurityStoryHostFacts` | Defines host-specific facts and integration behavior. |
| `securityStoryBackHref` | Resolves the back destination. |
| `securityStoryBackLabel` | Resolves the back-button label. |
| `SecurityStoryLoadError` | Presents retryable fetch failures. |
| `EmptyState` | Presents missing or unpublished stories. |
| `LoadingFallback` | Provides the outer loading presentation. |
| `ArticleDetailLayout` | Provides the optional standalone article shell. |
| `PageRecord` and `recordHref` | Registers the current story with record-aware host infrastructure. |
| `EMPTY_SECURITY_STORY` | Supplies a structurally valid story during loading. |

These dependencies are part of the OpenFrame OSS Library artifact consumed by this repository. The frontend application supplies the host runtime, endpoint implementation, and route configuration rather than reimplementing the shared page.

## Operational Considerations

- **Endpoint compatibility:** The endpoint must return a `SecurityStory` for the requested slug and should distinguish missing stories so `useSelfFetch` can expose `notFound` correctly.
- **Slug safety:** Slugs are passed through `encodeURIComponent`; hosts should not expect raw path separators or unescaped URL characters.
- **SSR and hydration:** Prefer `initialData` when the host already has the story on the server. This avoids an unnecessary client fetch and keeps previews deterministic.
- **Sharing policy:** Do not infer whether a story is shareable in the host. The body removes sharing for withdrawn stories and otherwise requires `host.share`.
- **Route ownership:** Supply `pdfUrl`, `cveBasePath`, `cveHref`, and `fixPage` only when the host owns the corresponding destinations.
- **Scrolling:** Do not assume the phone action bar applies inside an application shell. `runInMingo` controls that distinction.
- **Related content:** Use `relatedContent` when the host needs a server-built or route-specific rail; otherwise the default security-advisory suggestions are used.

## Summary

The Security Story Detail Page is a lifecycle and integration shell around the security-story presentation system. It standardizes fetching, SSR seeding, loading skeletons, failure recovery, empty states, navigation, record registration, and host customization. `SecurityStoryBody` remains responsible for the reader experience, while `SecurityStoryHostFacts` keeps site-specific routes and policy outside the shared component.
