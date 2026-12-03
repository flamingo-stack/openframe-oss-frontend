# Dev Section Page

## Overview

The Dev Section Page module is a client-side, full-page composition for OpenFrame development-center surfaces. It standardizes the page shell, title and back-navigation treatment, URL-driven search and filtering, page-specific list content, and the optional FAQ section.

The component is published by the `@flamingo-stack/openframe-frontend-core` package and is consumed by the library's roadmap, delivery, releases, onboarding, and help-center page surfaces. The implementation is in the [Dev Section Page source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/shared/dev-section/dev-section-page.tsx).

## Responsibilities

Dev Section Page owns the page-level composition rather than the records displayed in the list. Its responsibilities are to:

- Resolve the requested section from `OPENFRAME_DEV_SECTIONS`.
- Select the canonical title and description, while allowing an embedding surface to override either value.
- Convert the back-button configuration into a router-backed callback.
- Render the canonical page layout and the shared development-section view.
- Provide an insertion point before search and filter controls.
- Append the shared FAQ section when the runtime has an FAQ endpoint.
- Choose between a standalone page shell and a host-provided page container.

The page-specific `children` content remains owned by the caller. This keeps list fetching, record rendering, and section-specific actions separate from the common page chrome.

## Architecture Overview

Dev Section Page is a thin orchestration layer around shared library components. The outer shell is optional because the same page can run as a standalone marketing or hub surface, or inside an application layout that already supplies a `main` element and page container.

```mermaid
flowchart TD
    Caller["Section page or embedding surface"] --> DevPage["DevSectionPage"]
    DevPage --> Registry["OPENFRAME_DEV_SECTIONS"]
    DevPage --> Router["Navigation router"]
    DevPage --> ShellDecision{"Standalone shell?"}
    ShellDecision -->|"yes"| PageShell["PageShell"]
    ShellDecision -->|"no"| Content["page-shell-content"]
    PageShell --> Layout["PageLayout"]
    Content --> Layout
    Layout --> View["DevSectionView"]
    View --> Controls["Search and filter controls"]
    View --> List["Caller-provided list body"]
    Layout --> Faq["SharedPageFaq"]
```

## Composition And Rendering

The component builds the page in three stages:

1. It reads the section configuration and creates `backCfg`.
2. It creates an inner `PageLayout` containing `DevSectionView` and `SharedPageFaq`.
3. It wraps that inner layout in `PageShell` when `shell` is true; otherwise it returns a `page-shell-content` container.

`DevSectionView` receives `showHeading={false}`. Consequently, the page title is rendered once by `PageLayout`, while the view supplies the synchronization indicator, optional pre-controls, search and filter controls, and the list body.

```mermaid
sequenceDiagram
    participant Host as "Host page"
    participant Page as "DevSectionPage"
    participant Config as "Section registry"
    participant Layout as "PageLayout"
    participant View as "DevSectionView"
    participant List as "List body"
    participant Faq as "SharedPageFaq"

    Host->>Page: Provide sectionKey, children, and options
    Page->>Config: Resolve section metadata
    Page->>Layout: Provide title, subtitle, and back callback
    Layout->>View: Render controls without duplicate heading
    View->>Config: Read search, filter, and mirror settings
    View->>List: Render caller-provided children
    Layout->>Faq: Render FAQ when an endpoint is configured
    Page-->>Host: Return shell-wrapped page
```

## Section Configuration

The `sectionKey` selects a record in `OPENFRAME_DEV_SECTIONS`. The registry currently describes these section families:

| Key | Surface | Search Or Filter Behavior | Mirrored Data |
| --- | --- | --- | --- |
| `roadmap` | Development Roadmap | Search and status filter | Yes |
| `delivery` | Bug-fixes & Enhancements | Search and type filter | Yes |
| `releases` | Product Releases | Search and status filter | No |
| `onboarding` | Getting Started | Host-provided controls; registry search and filter are absent | No |
| `tickets` | Help Center | Search and status filter; clearing search also clears the linked ticket parameter | Yes |

The registry also supplies each section's hero copy, URL path, icon, navigator metadata, search parameter, filter parameter, default filter value, and filter options. Dev Section Page uses the hero title and description by default but does not render the registry icon itself; the canonical `PageLayout` title block is the page-level header.

## Public API

### `DevSectionPageProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `sectionKey` | `OpenframeDevSectionKey` | Required | Selects the section configuration and determines the controls used by `DevSectionView`. |
| `children` | `ReactNode` | Required | The page-specific list body, such as a roadmap or release list. |
| `preControls` | `ReactNode` | Omitted | Content placed between the page heading and the search or filter controls. Useful for entry actions or custom controls. |
| `backButton` | `{ label?: string; href?: string } \| false` | `{ label: 'Back to home', href: '/' }` | Configures the back action. Passing `false` removes the back button. |
| `title` | `string` | Section hero title | Overrides the section's default hero title. |
| `subtitle` | `string` | Section hero description | Overrides the section's default hero description. |
| `shell` | `boolean` | `true` | Controls whether the component renders its own `PageShell`. Set to `false` when the host layout already owns the page container. |

### Back-Button Semantics

The `backButton` prop has three modes:

- Omitted: renders `Back to home` and routes to `/`.
- Object: uses the optional label and href, falling back independently to the default label and `/`.
- `false`: passes no back-button configuration to `PageLayout`, hiding the affordance.

Navigation uses the library's `useRouter` adapter and calls `router.push` only when the user activates the back button. This keeps the component compatible with the host navigation abstraction rather than coupling it directly to a framework router implementation.

### Shell Semantics

Use the default `shell` value when the page is mounted as a standalone surface. In this mode, `PageShell` provides the page's `main` element, background, maximum width, and shell-level layout behavior.

Set `shell={false}` when an application layout already provides the outer page container. The component then renders only a `page-shell-content` padding box, avoiding a nested `main` element while still consuming the host's page-shell CSS variables.

## Control And URL Behavior

Search and filter behavior is implemented by `DevSectionView`, which receives the same `sectionKey` as the page wrapper.

### Search

- The input is initialized from the configured URL parameter.
- Typing updates local input state without changing the URL for every keystroke.
- Submitting commits the trimmed value through `router.replace` without scrolling.
- Clearing the input commits immediately.
- When configured, `clearParamKeys` are also removed during an empty search commit. This supports ticket deep links whose search and ticket parameters represent one linked context.
- When the URL changes through navigation, the input is synchronized back to the URL value.

### Filter

- The current value comes from the configured URL parameter.
- The configured default value is represented by an absent URL parameter.
- Selecting the default removes the parameter.
- Selecting another option sets the parameter.
- Filter changes use `router.replace` with `scroll: false`, preserving the current page position.

### Custom Controls

Some sections do not use the built-in search and filter controls. The onboarding configuration intentionally sets both registry controls to `null`, allowing the host to supply a custom search or dynamic section selector through `preControls`. The same slot supports actions such as opening a new ticket above the standard controls.

## Data Flow

```mermaid
flowchart LR
    Url["URL search and filter parameters"] --> View["DevSectionView"]
    Registry["Section registry"] --> View
    View --> Input["Controlled search input"]
    View --> Pills["Filter pills"]
    Input -->|"Enter or clear"| Replace["router.replace"]
    Pills -->|"Selection"| Replace
    Replace --> Url
    View --> Provider["PageDataSyncProvider"]
    Provider --> List["Mirrored or local list body"]
    List --> Children["DevSectionPage children"]
```

## Integration Pattern

A host page normally supplies a section key and its list body. The following example illustrates the composition without prescribing a particular routing framework or data-fetching implementation.

```tsx
import { DevSectionPage } from '@flamingo-stack/openframe-frontend-core';

export function RoadmapPage() {
  return (
    <DevSectionPage sectionKey="roadmap">
      <RoadmapList />
    </DevSectionPage>
  );
}
```

An embedded surface that already has an application shell can avoid a nested page container and customize navigation text:

```tsx
<DevSectionPage
  sectionKey="releases"
  shell={false}
  backButton={{ label: 'Back to dashboard', href: '/dashboard' }}
>
  <ReleaseList />
</DevSectionPage>
```

A host can insert a custom action or control surface before the built-in controls:

```tsx
<DevSectionPage
  sectionKey="tickets"
  preControls={<OpenTicketForm />}
>
  <TicketList />
</DevSectionPage>
```

## Component Interaction Details

### `PageLayout`

PageLayout is the canonical owner of the page title, subtitle, title size, title wrapping, and back-button presentation. Dev Section Page deliberately routes the section's title and description through this component so development-center pages use the same header treatment as other shared document and help-center pages.

### `DevSectionView`

DevSectionView owns section-specific controls and list layout. Dev Section Page disables its own heading to prevent duplicate titles. The view still renders the page-data synchronization row, optional pre-controls, search or filter controls when configured, and the supplied children.

### `SharedPageFaq`

SharedPageFaq is rendered after the section view. It checks the endpoint runtime for an FAQ URL and renders the FAQ section only when that endpoint is available. This makes the FAQ area optional without requiring the page wrapper to branch on deployment-specific configuration.

### `PageShell`

PageShell is used only in standalone mode. The non-shell path deliberately uses a simple content container so an embedding application can retain ownership of the outer `main` element.

## Process Flow

```mermaid
flowchart TD
    Start["Receive props"] --> Resolve["Resolve section configuration"]
    Resolve --> Back["Build back-button callback"]
    Back --> Header["Choose title and subtitle overrides"]
    Header --> Inner["Compose PageLayout"]
    Inner --> Controls["Mount DevSectionView with heading hidden"]
    Controls --> Body["Mount children list body"]
    Body --> Faq["Mount conditional FAQ"]
    Faq --> ShellCheck{"shell enabled?"}
    ShellCheck -->|"yes"| Standalone["Return PageShell"]
    ShellCheck -->|"no"| Embedded["Return page-shell-content"]
```

## Extension Guidance

To add a new development-center surface:

1. Add the section metadata to `OPENFRAME_DEV_SECTIONS`, including hero copy and any search or filter configuration.
2. Create a small host page that mounts `DevSectionPage` with the new key.
3. Provide the section-specific list body as `children`.
4. Use `preControls` for controls or actions that must appear before the standard search and filter area.
5. Set `shell={false}` only when the host layout already supplies the outer page container.

This design keeps the page wrapper stable while allowing section behavior to evolve through registry configuration and caller-owned list components.

## Operational Considerations

- The component is marked `'use client'` because it uses the router hook and interactive child controls.
- Search and filter changes use replacement navigation, so they do not add every control change to browser history.
- The list body must understand the URL parameters defined by its section configuration if it is expected to react to search or filter changes.
- A section with no built-in controls is still supported; `DevSectionView` renders the synchronization row, any pre-controls, and the children.
- The default back target is `/`, which may not be appropriate for an embedded host. Override it or disable the button explicitly.
- No tests for `DevSectionPage` were recorded in the available code-graph snapshot; consumers and behavior should therefore be verified in the host page or integration test suite when changing the public props or section registry.

## Source And Ownership

The implementation belongs to the OpenFrame OSS Library and is consumed by this repository through the `@flamingo-stack/openframe-frontend-core` artifact. The published dependency is pinned in this application to the package preview version recorded by the repository ecosystem metadata. Changes to the shared implementation should be reviewed as library changes, with particular attention to shell nesting, URL parameter compatibility, and the registry contract.
