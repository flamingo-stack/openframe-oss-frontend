# Layout Page Layout

The Layout Page Layout module provides the canonical page-level shell for OpenFrame surfaces. It combines an optional `TitleBlock` header with a flexible content column, giving pages consistent spacing, responsive actions, loading behavior, and header visibility rules.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed by this repository's web application. The current source is [page-layout.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/layout/page-layout.tsx).

> **Maintenance Notice:** `PageLayout` is frozen canonical page chrome. Preserve its existing markup, CSS classes, defaults, and prop contract unless explicit human sign-off has been obtained. Additive, default-preserving exceptions are documented in the prop reference below.

## Purpose And Scope

`PageLayout` is a presentational container rather than a data-fetching or routing component. It is responsible for:

- Providing a full-width vertical flex container for a page.
- Rendering a `TitleBlock` when page-header content exists and `showHeader` permits it.
- Passing title, subtitle, imagery, navigation, action, selector, and loading state to the header.
- Maintaining the standard large spacing between the header and page content.
- Adding bottom padding for pages that use primary action buttons on smaller viewports.
- Allowing callers to add page-specific classes without changing the shared layout behavior.

It does not fetch records, manage authentication, perform navigation itself, or interpret action callbacks. Those responsibilities remain with page-level callers and the components supplied through props.

## Architecture Overview

The module is a thin composition layer around `TitleBlock`. Its layout decisions are deliberately small and explicit so that the shared page chrome remains stable across OpenFrame surfaces.

```mermaid
flowchart TD
    Caller["Page Component"] --> PageLayout["PageLayout"]
    PageLayout --> HeaderGate["Header Presence Gate"]
    HeaderGate --> TitleBlock["TitleBlock"]
    PageLayout --> ContentColumn["Content Column"]
    TitleBlock --> PageActions["Page Actions"]
    TitleBlock --> BackButton["Back Button"]
    TitleBlock --> HeaderVisuals["Title, Subtitle, Image, And Loading Visuals"]
    ContentColumn --> Children["Page Children"]
```

### Layer Responsibilities

| Layer | Responsibility |
| --- | --- |
| Page Component | Supplies content, display data, callbacks, action definitions, and loading state. |
| `PageLayout` | Decides whether the header exists, forwards header props, and establishes page spacing. |
| `TitleBlock` | Renders title typography, subtitle, image, back button, actions, selector, responsive behavior, truncation, and skeletons. |
| Page Actions | Renders action buttons, menus, links, split buttons, and action loading placeholders. |
| Page Children | Supplies the page-specific list, form, detail view, dashboard, or other content. |

## Component Relationships And Dependencies

`PageLayout` has one runtime layout dependency of particular importance: `TitleBlock`. It also uses the shared `cn` class-name helper and imports types for actions, action menus, and breakpoint-aware skeleton line counts.

```mermaid
flowchart LR
    PageLayout["PageLayout"] -->|"renders when header exists"| TitleBlock["TitleBlock"]
    PageLayout -->|"merges classes"| ClassNames["cn Helper"]
    PageLayout -.->|"type only"| ActionTypes["PageActionButton And ActionsMenuGroup"]
    PageLayout -.->|"type only"| SkeletonTypes["TextLinesByBreakpoint"]
    TitleBlock -->|"renders"| Actions["PageActions"]
    TitleBlock -->|"renders"| Back["BackButton"]
    TitleBlock -->|"uses"| TitleSupport["Title, Image, Tooltip, And Skeleton Primitives"]
```

The module belongs to the layout portion of the upstream frontend-core artifact. The application does not need to duplicate the implementation locally; it should compose the exported `PageLayout` with page-specific children and callbacks.

## Render Structure

At a high level, the rendered structure is:

1. An outer full-width column container.
2. An optional `TitleBlock` header.
3. A flex-growing content column containing `children`.
4. A standard large gap between content sections.
5. Conditional bottom padding when primary action buttons require mobile-safe space.

```mermaid
flowchart TD
    Start["Render PageLayout"] --> Outer["Create Full-Width Flex Column"]
    Outer --> HeaderCheck{{"Header Enabled And Has Header Data?"}}
    HeaderCheck -->|"yes"| RenderHeader["Render TitleBlock"]
    HeaderCheck -->|"no"| RenderContent["Render Content Column"]
    RenderHeader --> RenderContent
    RenderContent --> PaddingCheck{{"Primary Button Actions?"}}
    PaddingCheck -->|"yes"| MobilePadding["Add Mobile Bottom Padding"]
    PaddingCheck -->|"no"| Children["Render Children"]
    MobilePadding --> Children
    Children --> Finish["Complete Page Layout"]
```

## Header Presence Rules

The header is rendered only when both of these conditions are true:

- `showHeader` is true. It defaults to true.
- At least one header signal is present: `title`, `subtitle`, `image`, `backButton`, non-empty `actions`, `selector`, or `loading`.

This means a page can use `PageLayout` for consistent content spacing without producing an empty header. Conversely, `loading` is itself a header signal, allowing a skeleton header to appear before title data is available.

`menuActions` alone does not satisfy the header presence check. A caller that needs a menu-only header should also provide a title, selector, action entry, or loading state.

## Data And Control Flow

`PageLayout` does not transform business data. It derives only two local booleans:

- `hasActions`: true when `actions` exists and contains at least one item.
- `needsBottomPadding`: true when there are actions and `actionsVariant` is `primary-buttons`.

All other values are forwarded to `TitleBlock` unchanged.

```mermaid
sequenceDiagram
    participant Page as Page Component
    participant Layout as PageLayout
    participant Header as TitleBlock
    participant Content as Page Content
    Page->>Layout: Provide props and children
    Layout->>Layout: Evaluate header and padding conditions
    alt Header is present
        Layout->>Header: Forward header and loading props
        Header-->>Layout: Render page chrome
    else Header is absent
        Layout-->>Layout: Skip header
    end
    Layout->>Content: Render children in content column
    Content-->>Page: Display page surface
```

## Props Reference

### Content And Header Identity

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `React.ReactNode` | Required | Page content rendered inside the flex-growing content column. |
| `title` | `string` | Unset | Primary page title. |
| `subtitle` | `string` | Unset | Secondary text below the title. |
| `image` | `{ src: string; alt?: string }` | Unset | Header image information forwarded to `TitleBlock`. |
| `backButton` | `{ label?: string; onClick: () => void }` | Unset | Back navigation control configuration. The callback is supplied by the caller. |
| `showHeader` | `boolean` | `true` | Enables or disables the header. When false, `TitleBlock` is not rendered. |
| `headerVariant` | `'plain' \| 'card'` | Unset | Header visual variant. The `TitleBlock` default is plain; card styling adds a mobile card surface and collapses to plain on larger content breakpoints. |

### Actions And Desktop Selection

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `actions` | `PageActionButton[]` | Unset | Page actions such as buttons, links, split buttons, or submenu actions. |
| `actionsVariant` | `'icon-buttons' \| 'primary-buttons' \| 'menu-primary'` | `'icon-buttons'` | Controls the action presentation. |
| `menuActions` | `ActionsMenuGroup[]` | Unset | Grouped menu items forwarded to the header action system. |
| `selector` | `React.ReactNode` | Unset | Desktop-only control, such as a tab selector, rendered with actions and hidden on mobile by the header implementation. |

An action can be a labeled or icon-only control, a link, a split button, or a submenu action. Icon-only actions should provide an accessible name through their action configuration. `PageLayout` does not validate or execute these actions; it passes them to `TitleBlock` and its action renderer.

### Typography And Title Presentation

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `titleSize` | `'h1' \| 'h2'` | `'h2'` in `TitleBlock` | Selects the title typography. The default preserves the frozen baseline; `h1` is an additive opt-in for unified Help Center pages. |
| `titleAdornment` | `React.ReactNode` | Unset | Node rendered inline after the title, such as a status tag. |
| `titleWrap` | `boolean` | `false` | Allows long titles to wrap instead of using the default single-line truncation behavior. |

These options are forwarded to `TitleBlock`; they do not change the page content column.

### Loading Behavior

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `loading` | `boolean` | Unset | Replaces title and subtitle text with line-box-accurate loading visuals and also makes the header eligible to render. |
| `loadingActions` | `boolean` | Unset | Requests action placeholders while the final action set is still unknown. This is independent of `loading`. |
| `subtitleRow` | `'when-set' \| 'while-loading' \| 'always'` | `'when-set'` in `TitleBlock` | Controls whether the subtitle row occupies space while optional record data is loading or absent. |
| `titleSkeletonLines` | `TextLinesByBreakpoint` | Unset | Supplies title skeleton line counts for phone, medium, large, and optional extra-large breakpoints. It is forwarded unchanged. |

Use `loading` when the title or subtitle is not yet available. Use `loadingActions` when the action set is not yet known, even if the title is already ready. This separation prevents real route-level actions from being replaced unnecessarily while record data loads.

### Styling Hooks

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `className` | `string` | Unset | Additional classes on the outer page container. |
| `contentClassName` | `string` | Unset | Additional classes on the content column. |

The class-name helper merges these values with the canonical layout classes. Callers should prefer these hooks over changing shared layout markup.

## Spacing And Responsive Behavior

The outer container uses a full-width vertical flex layout. The content column uses `flex-1`, allowing it to fill the available page height, and applies `var(--spacing-system-l)` between its child sections.

When the page has at least one action and uses `primary-buttons`, the content column receives `pb-28` on smaller viewports. That padding is removed at the `content-md` breakpoint. This behavior reserves space for the mobile action treatment while avoiding unnecessary desktop space.

The header's detailed responsive behavior belongs to `TitleBlock`, including:

- Desktop and mobile action presentation.
- Desktop-only selector visibility.
- Plain versus card header treatment.
- Title truncation and optional wrapping.
- Title and subtitle skeleton geometry.
- Back-button placement and column-header coordination.

## Usage Pattern

A page typically supplies a title, optional record-derived subtitle, actions, and its main content. The following example illustrates the composition contract without prescribing a specific page implementation.

```tsx
<PageLayout
  title={pageTitle}
  subtitle={pageSubtitle}
  actions={actions}
  actionsVariant="primary-buttons"
  loading={isLoading}
  loadingActions={actionsAreLoading}
>
  <PageContent />
</PageLayout>
```

For a page whose subtitle is optional record data, choose the subtitle-row policy deliberately:

- Use `when-set` when the header should avoid reserving an empty subtitle row.
- Use `while-loading` when the loading header should show a complete-looking subtitle row but may become shorter after the record resolves.
- Use `always` when the loaded page always has a subtitle and header height must remain stable.

For long CMS-controlled titles, use `titleWrap` and provide `titleSkeletonLines` when loading geometry should match the expected wrapped title.

## Accessibility And Interaction Considerations

`PageLayout` itself does not create interactive elements, but its props feed interactive components. Callers should therefore:

- Provide an accessible name for icon-only page actions.
- Supply meaningful `alt` text when a header image conveys information.
- Keep `backButton.onClick` safe and deterministic because the layout does not add navigation guards.
- Preserve the default title behavior unless wrapping is explicitly required; the default truncation avoids uncontrolled header growth.
- Keep loading state aligned with the data that actually determines the title, subtitle, and action set.

The title and subtitle truncation tooltips, skeleton accessibility attributes, and focus behavior are implemented by the forwarded header and action components rather than by `PageLayout`.

## Maintenance Constraints

The file-level contract identifies `PageLayout` and its title chrome as finalized. In particular, do not:

- Replace the `TitleBlock` composition with another header primitive.
- Change the default title size from `h2`.
- Remove or alter the standard spacing classes.
- Rename, remove, or reinterpret existing props.
- Move action or loading decisions into page-specific markup.
- Restyle the component merely to unify it with another surface.

If a new surface needs different chrome, create a separate component. The sanctioned options in the current contract are additive and default-preserving: `titleSize`, `titleWrap`, and `subtitleRow`, plus the related loading and skeleton controls already exposed by the component.

## Testing And Review Guidance

Changes involving this module should verify at least the following states:

1. A page with a title and children renders the header and content gap.
2. A page with children only does not render an empty header.
3. `showHeader={false}` suppresses the header even when title data exists.
4. `loading` renders a header without a resolved title.
5. `loadingActions` can render action placeholders when `actions` is empty.
6. `primary-buttons` adds mobile bottom padding and removes it at the content medium breakpoint.
7. `titleSize`, `titleWrap`, and `subtitleRow` preserve their documented defaults.
8. `className` and `contentClassName` are merged without removing canonical classes.
9. Header actions, selector visibility, back-button behavior, and truncation remain delegated to `TitleBlock`.

Because the component is shared by many surfaces, visual regression coverage is especially important. A seemingly local class or default change can affect OpenFrame pages, documentation views, developer sections, and other consumers of the frontend-core library.

## Runtime Characteristics

- **State:** No internal React state.
- **Effects:** None in `PageLayout`.
- **Network access:** None.
- **Routing:** None; callbacks and links are supplied through props.
- **Data transformation:** Only local presence and padding checks.
- **Rendering model:** Client component, because the upstream file declares `'use client'` and composes interactive client-side primitives.
- **Primary output:** A responsive page shell with optional title chrome and a content region.
