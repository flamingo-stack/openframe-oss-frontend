# Dev Section Page

The Dev Section Page module is the full-page composition used by OpenFrame development-center surfaces. It provides a consistent page shell, title and subtitle treatment, optional back navigation, section-specific search and filtering, a host-supplied list body, and a shared FAQ region.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. Its implementation is maintained in the [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/dev-section/dev-section-page.tsx).

## Purpose and Scope

Dev Section Page is intentionally a composition layer rather than a data-fetching page. It does not own the roadmap, delivery, release, onboarding, or ticket list. Instead, it combines:

- A registered development section identified by `sectionKey`.
- The canonical `PageLayout` and `PageShell` primitives from the shared UI layer.
- `DevSectionView`, which supplies synchronization state, optional controls, and the page body slot.
- A host-provided `children` node containing the section-specific records or content.
- `SharedPageFaq`, which renders the common FAQ section when a runtime FAQ endpoint is configured.

This separation allows each host page to reuse the same frame while retaining control over its list implementation and specialized controls.

## Architecture Overview

```mermaid
flowchart TD
    HostPage["Host Page"] --> DevSectionPage["DevSectionPage"]
    DevSectionPage --> SectionRegistry["OPENFRAME_DEV_SECTIONS"]
    DevSectionPage --> PageShell["PageShell"]
    DevSectionPage --> PageLayout["PageLayout"]
    PageLayout --> DevSectionView["DevSectionView"]
    PageLayout --> SharedFaq["SharedPageFaq"]
    DevSectionView --> SearchFilter["Search and Filter Controls"]
    DevSectionView --> ListBody["Host-Supplied List Body"]
    DevSectionView --> SyncProvider["PageDataSyncProvider"]
    PageLayout --> TitleBlock["Canonical Title Block"]
```

The normal composition is `PageShell` around `PageLayout`, with `DevSectionView` and the shared FAQ rendered as `PageLayout` children. When the host already owns the page container, Dev Section Page omits the outer shell while preserving the inner content padding.

## Component Responsibilities

### DevSectionPage

`DevSectionPage` is the public entry point. It performs the following work:

1. Reads the section definition from `OPENFRAME_DEV_SECTIONS`.
2. Reads the host-provided title sizing policy through `useHelpCenterTitleSize`.
3. Creates a router-backed back-button callback with `useRouter`.
4. Renders the canonical title and subtitle through `PageLayout`.
5. Mounts `DevSectionView` with the selected section and list body.
6. Appends `SharedPageFaq` to the page layout.
7. Chooses between a standalone `PageShell` and a padding-only content container according to `shell`.

The component is a client component because it uses React hooks and the navigation shim.

### DevSectionView

`DevSectionView` owns section-level presentation and URL-driven controls. It:

- Reads search and filter definitions from the same section registry.
- Loads current values from URL search parameters.
- Replaces the current URL without scrolling when search or filter values change.
- Removes the search parameter when a search is cleared.
- Removes any configured companion parameters listed in `clearParamKeys` when a search is cleared.
- Wraps the section content in `PageDataSyncProvider` using the section's `mirrored` flag.
- Renders an optional `preControls` slot before search and filter controls.
- Renders the supplied `children` as the section-specific content.

`DevSectionPage` passes `showHeading={false}` because the page title is already rendered by `PageLayout`. This avoids a duplicate section heading while retaining the synchronization row supplied by `DevSectionView`.

### OPENFRAME_DEV_SECTIONS

The registry is the source of truth for supported development-center sections. The current entries are:

| Section Key | Route | Hero Title | Search | Filter | Mirrored |
| --- | --- | --- | --- | --- | --- |
| `roadmap` | `/roadmap` | Development Roadmap | Roadmap item search | Status | Yes |
| `delivery` | `/bug-fixes-and-enhancements` | Bug-fixes & Enhancements | Task search | Type | Yes |
| `releases` | `/releases` | Product Releases | Release search | Status | No |
| `onboarding` | `/onboarding-guides` | Getting Started | Host-provided custom control | Host-provided dynamic pills | No |
| `tickets` | `/tickets` | Help Center | Ticket search | Status | No |

The registry also provides navigator metadata, icons, URL parameter keys, default filter values, and section-specific descriptions. `DevSectionPage` uses the `hero.title` and `hero.description` values unless the host supplies overrides.

## Public API

### DevSectionPageProps

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `sectionKey` | `OpenframeDevSectionKey` | Required | Selects a definition from `OPENFRAME_DEV_SECTIONS`. |
| `children` | `ReactNode` | Required | Supplies the page-specific list or content body. |
| `preControls` | `ReactNode` | Not rendered | Inserts host-specific controls between the hero and the standard search or filter controls. |
| `backButton` | `{ label?: string; href?: string } \| false` | Back to home at `/` | Configures back navigation. Pass `false` to remove the affordance. |
| `title` | `string` | Registry hero title | Overrides the section hero title. |
| `subtitle` | `string` | Registry hero description | Overrides the section hero description. |
| `shell` | `boolean` | `true` | Controls whether the component owns the standalone page shell. |

### Children Contract

The `children` prop is deliberately unconstrained beyond `ReactNode`. A host can provide a roadmap list, delivery table, release cards, onboarding content, or ticket list without changing the page frame. The child content is rendered after the control region and remains inside `DevSectionView`'s synchronization provider.

### Back Button Contract

The back-button behavior has three modes:

- **Omitted:** The component creates a button labeled `Back to home` that navigates to `/`.
- **Configured:** The supplied label and route are used, with omitted fields falling back to the default label or `/` route.
- **Disabled:** Passing `false` causes no back-button configuration to be passed to `PageLayout`.

Navigation uses the shared router shim and calls `router.push`, allowing the same component to operate in supported embedded and application environments.

## Rendering Modes

### Standalone Mode

With the default `shell={true}`, the component renders its inner layout inside `PageShell`. This is intended for marketing, hub, or other surfaces that do not already provide a page-level container. The shell supplies the page `main` element, background, maximum width, and the outer page treatment.

```tsx
<DevSectionPage sectionKey="roadmap">
  <RoadmapList />
</DevSectionPage>
```

### Host Layout Mode

With `shell={false}`, the component renders a `page-shell-content` padding box instead of another page shell. This is intended for a host layout such as an application layout that already owns the `main` element and page container.

```tsx
<DevSectionPage sectionKey="releases" shell={false}>
  <ReleaseList />
</DevSectionPage>
```

This mode prevents nested `main` elements while preserving the host's page-shell CSS variables and content spacing.

## Rendering Flow

```mermaid
sequenceDiagram
    participant Host as Host Page
    participant Page as DevSectionPage
    participant Registry as Section Registry
    participant Layout as PageLayout
    participant View as DevSectionView
    participant Body as List Body

    Host->>Page: Provide sectionKey and children
    Page->>Registry: Resolve section definition
    Page->>Layout: Provide title, subtitle, title size, and back button
    Layout->>View: Render section controls and body
    View->>Registry: Read search, filter, and mirrored settings
    View->>Body: Render host-provided content
    Layout-->>Page: Render shared FAQ when configured
    Page-->>Host: Return complete development-center page
```

## Search and Filter Data Flow

Search and filter state is represented in the URL rather than local component state. This makes filtered pages shareable, restorable, and compatible with deep links.

```mermaid
flowchart TD
    URL["Current URL Search Parameters"] --> ReadState["Read Current Search and Filter Values"]
    ReadState --> Controls["Render Search Bar and Filter"]
    Controls --> UserAction["User Changes Control"]
    UserAction --> CloneParams["Clone URL Parameters"]
    CloneParams --> UpdateParams["Set or Remove Section Parameters"]
    UpdateParams --> ReplaceURL["router.replace with scroll disabled"]
    ReplaceURL --> URL
    ClearSearch["Clear Search"] --> RemoveLinked["Remove clearParamKeys"]
    RemoveLinked --> ReplaceURL
```

### Search Behavior

When a non-empty search value is submitted, `DevSectionView` sets the section's configured search parameter. When the value is empty, it deletes that parameter and also deletes every parameter in `clearParamKeys`.

The companion-parameter behavior supports deep links that combine a search term with an open record or drawer. The ticket section uses this behavior so clearing a ticket search also clears the linked ticket-open parameter.

### Filter Behavior

Changing a filter updates its configured parameter. Selecting the default value, normally `all`, removes the parameter instead of serializing the default. This keeps default URLs compact and makes the absence of a filter equivalent to the default state.

Both search and filter updates use `router.replace` with `{ scroll: false }`, preserving the current scroll position while the list responds to the new URL state.

## Section-Specific Composition

### Roadmap

The roadmap section supplies a roadmap search field and a status filter. Its content is marked as mirrored, so the synchronization provider can communicate that the displayed records are mirrored from another source. The host supplies the roadmap list as `children`.

### Delivery

The delivery section supplies task search and a type filter. It uses the same page frame as the roadmap but receives different registry copy, route metadata, and filter options.

### Releases

The releases section supplies release search and a status filter. It is not marked as mirrored. Release notes and release cards remain the responsibility of the host-provided body.

### Onboarding

Onboarding intentionally has no standard search or filter configuration. Its host supplies a custom RAG-backed search control and dynamic section pills through `preControls`. This demonstrates that `preControls` is an extension point, not merely decorative content.

### Tickets

The ticket section supplies ticket search and a status filter. It also configures `clearParamKeys` so clearing a search removes the linked ticket-open context used by ticket deep links. The help-center host can additionally place an action, such as an open-ticket form, in `preControls`.

## Layout and Styling Semantics

The page title and subtitle are rendered by the canonical `PageLayout` title block. `DevSectionPage` passes `titleSize` from `useHelpCenterTitleSize`, so development-center pages follow the title sizing policy established by the host help-center provider.

The component also passes `titleWrap`, allowing long section titles or host overrides to wrap according to the shared layout rules. `DevSectionView` is instructed not to render its own heading, preventing two competing hero titles on the same page.

The `shell` choice affects structure, not the section content:

- `true` renders the standalone shell and its page container.
- `false` renders only `page-shell-content` and expects the host to provide the surrounding page container.
- Both modes consume the host's page-shell CSS variables for consistent spacing.

## FAQ Integration

`SharedPageFaq` is rendered after `DevSectionView` inside `PageLayout`. It checks runtime endpoint configuration for `faqsUrl` and renders the FAQ section only when that endpoint is available. As a result, the page composition remains stable across deployments while FAQ availability remains environment-driven.

## Extension Procedure

To add a new development-center section:

1. Add a new entry to `OPENFRAME_DEV_SECTIONS` with its route, hero copy, icon, mirroring state, and optional search and filter definitions.
2. Extend `OpenframeDevSectionKey` if the registry type does not infer the new key automatically.
3. Create a host page that mounts `DevSectionPage` with the new key.
4. Provide the section-specific body through `children`.
5. Use `preControls` for controls that do not fit the standard local search and filter model.
6. Decide whether the host owns the page container. Use `shell={false}` when it already provides a `main` and page shell.

The page frame itself does not need to change for a normal new section.

## Operational Considerations

- **URL compatibility:** Search and filter parameter names come from the registry. Changing them can invalidate existing deep links and browser history.
- **Deep-link cleanup:** If a search parameter controls a related open-record or drawer state, add that state parameter to `clearParamKeys`.
- **Nested containers:** Hosts with an existing page shell should use `shell={false}` to avoid nested page containers.
- **Title consistency:** Prefer registry hero copy for standard OpenFrame surfaces. Use `title` and `subtitle` overrides only when an embed or branded host needs different wording.
- **Content ownership:** Keep data loading and record rendering in the host-provided body. Dev Section Page should remain a stable composition boundary.
- **Runtime FAQ configuration:** The FAQ section may be absent by design when the runtime has no configured FAQ endpoint.

## Dependency Summary

| Dependency | Role |
| --- | --- |
| `useHelpCenterTitleSize` | Supplies the host-controlled title sizing policy. |
| `useRouter` | Provides environment-compatible push navigation for the back button. |
| `OPENFRAME_DEV_SECTIONS` | Supplies section metadata, hero copy, routes, and control configuration. |
| `PageShell` | Provides the standalone page container when `shell` is enabled. |
| `PageLayout` | Provides the canonical title block, back button, and layout composition. |
| `DevSectionView` | Provides synchronization state, URL-driven controls, and the body slot. |
| `SharedPageFaq` | Adds the optional shared FAQ section based on runtime configuration. |

## Summary

Dev Section Page is the reusable frame for OpenFrame development-center experiences. It centralizes page layout, title treatment, navigation, URL-driven controls, synchronization metadata, and FAQ placement while leaving section-specific data and content to the host. The registry-driven design makes new sections inexpensive to add and preserves consistent behavior across standalone, embedded, marketing, and application-hosted surfaces.
