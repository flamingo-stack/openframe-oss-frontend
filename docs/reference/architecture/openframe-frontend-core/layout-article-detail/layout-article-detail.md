# Layout Article Detail

The Layout Article Detail module provides the shared page-frame primitives used by article and detail experiences in OpenFrame. It is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed by this repository's `apps/web` application.

The module separates page landmarks from page-specific content. `ArticleDetailLayout` gives long-form content a readable maximum width, while `PageShell` supports wide pages and `PageMain` supports full-width section compositions. All three components render children supplied by the caller and do not fetch data, manage navigation, or impose a route.

## Module Source And Ownership

The implementation is maintained in the OpenFrame OSS Library rather than in this repository:

- Package: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- Source file: [`article-detail-layout.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/layout/article-detail-layout.tsx)
- Runtime consumer: `apps/web` in OpenFrame OSS Frontend

The source file imports the library's `cn` utility to merge default and caller-provided class names. The layout module therefore owns the structural contract, while the library's styling system owns class composition and design tokens.

## Responsibilities And Boundaries

### Responsibilities

- Render a semantic `main` landmark with the `bg-ods-bg` background class.
- Provide a single content box for shell-based layouts.
- Constrain wide pages to `1920px` and article/detail pages to `1280px`.
- Render optional structured-data nodes through the `schemas` prop.
- Allow per-instance content-box customization through `contentClassName`.
- Allow `PageMain` to accept a direct class override for full-width page compositions.

### Non-Responsibilities

- Loading article, release, case-study, or investor-update data.
- Rendering headings, bylines, markdown, media, comments, or related content.
- Managing routing, authentication, responsive state, or page-level height.
- Creating a second viewport-height container.
- Providing a provider, context, or imperative global for shell spacing.

## Architecture Overview

The module has a small public surface and a private composition helper. `PageShell` and `ArticleDetailLayout` delegate landmark rendering to `MainFrame`; `PageMain` uses the same landmark class directly but does not create the shell content box.

```mermaid
flowchart TD
    Consumer["apps/web page consumer"] --> Article["ArticleDetailLayout"]
    Consumer --> Shell["PageShell"]
    Consumer --> Full["PageMain"]
    Article --> Frame["MainFrame"]
    Shell --> Frame
    Frame --> Landmark["main landmark"]
    Landmark --> Schema["Optional schemas"]
    Landmark --> Content["One content box"]
    Full --> LandmarkDirect["Full-width main landmark"]
    Article --> ArticleWidth["1280px maximum width"]
    Shell --> ShellWidth["1920px maximum width"]
    Frame --> Background["bg-ods-bg"]
```

`MainFrame` is not exported. It provides the shared implementation for the two constrained layouts, ensuring that structured data is placed inside the page landmark and that children are rendered exactly once inside the content box.

## Component Responsibilities

### ArticleDetailLayout

`ArticleDetailLayout` is the primary component for readable detail pages, including blog posts, release notes, case studies, and investor updates.

Default content-box classes:

- `mx-auto`: centers the content box.
- `max-w-[1280px]`: limits the content box to a readable detail-page width.
- `px-6 py-6`: applies the base horizontal and vertical spacing.
- `content-md:px-20 content-md:py-10`: increases spacing at the library's `content-md` breakpoint.

Unlike `PageShell`, this component intentionally does not use the page-shell CSS custom-property system. Its spacing is fixed by the component defaults unless the caller supplies `contentClassName`.

### PageShell

`PageShell` is the wide-layout counterpart for list pages, dashboards, and other layouts that need a centered content region.

Default content-box classes:

- `page-shell-content`: identifies the shell content region for the page-shell styling system.
- `mx-auto`: centers the content box.
- `max-w-[1920px]`: caps the wide layout.

Outer padding is controlled by page-shell CSS custom properties defined by the library's page-shell stylesheet. An embedder can set the relevant `--page-shell-*` variables on any ancestor, and the cascade scopes those values to that subtree. This avoids passing spacing props through intermediate page components. A `contentClassName` override is the per-instance escape hatch and takes precedence when it supplies competing Tailwind padding utilities.

### PageMain

`PageMain` is intended for pages composed of full-width bands, such as marketing-style pages where each section supplies its own spacing. It renders one `main` landmark with `bg-ods-bg` and merges an optional `className` through `cn`.

Unlike the two shell components, `PageMain` does not add a centered content box, maximum width, or shell padding. Its children are responsible for their own section layout.

### MainFrame

`MainFrame` is the private shared implementation for `PageShell` and `ArticleDetailLayout`. It renders the following structure:

1. A `main` element with `bg-ods-bg`.
2. The optional `schemas` nodes.
3. A single `div` using the resolved `contentClassName`.
4. The caller's `children` inside that content box.

The implementation deliberately keeps the landmark count predictable: each shell component contributes one main landmark, and the content itself remains the responsibility of the caller.

## Public API

All layout components accept React nodes as children. The constrained layouts share the following props:

| Prop | Applies To | Type | Behavior |
| --- | --- | --- | --- |
| `children` | All components | `React.ReactNode` | Content rendered inside the component. Required. |
| `schemas` | `PageShell`, `ArticleDetailLayout` | `React.ReactNode` | Optional structured-data elements, such as breadcrumb or article schema nodes. Rendered inside the `main` landmark before the content box. |
| `contentClassName` | `PageShell`, `ArticleDetailLayout` | `string` | Optional classes merged onto the content box. Caller classes can override the default content spacing. |
| `className` | `PageMain` | `string` | Optional classes merged onto the full-width `main` landmark. |

The source declares these props through a shared internal `LayoutProps` interface for `PageShell` and `ArticleDetailLayout`. `PageMain` has its own smaller prop shape because it does not accept schemas or a content-box override.

## Layout Comparison

| Component | Landmark | Content Box | Maximum Width | Default Spacing | CSS Variable Spacing |
| --- | --- | --- | --- | --- | --- |
| `ArticleDetailLayout` | One `main` | Centered child `div` | `1280px` | `px-6 py-6`, then `content-md:px-20 content-md:py-10` | No |
| `PageShell` | One `main` | Centered child `div` | `1920px` | Page-shell defaults and `--page-shell-*` variables | Yes |
| `PageMain` | One `main` | None added | None added | Supplied by child sections | No |

## Rendering And Data Flow

The components are presentational. Page data and structured data are assembled by the consumer, passed as React nodes, and rendered without transformation. The only transformation performed by the module is class-name merging through `cn`.

```mermaid
sequenceDiagram
    participant Consumer as Page Consumer
    participant Layout as Layout Component
    participant Merge as cn Utility
    participant DOM as Rendered Document
    Consumer->>Layout: Provide children and optional props
    Layout->>Merge: Merge default classes with override
    Merge-->>Layout: Resolved class string
    Layout->>DOM: Render one main landmark
    Layout->>DOM: Render optional schemas
    Layout->>DOM: Render children in the selected structure
```

For `PageMain`, the flow skips the content-box and schema steps: it merges `className`, renders one `main`, and places children directly inside it.

## Content And Schema Placement

The `schemas` prop is designed for structured data associated with the page, such as breadcrumbs or article metadata. The component treats it as an opaque React node:

- It does not inspect or serialize schema content.
- It renders schemas before the content box.
- It does not add a schema prop to `PageMain`.
- It does not guarantee that a supplied node is a valid schema script; validation remains with the caller.

A consumer should keep visible article content inside `children` and pass page-level structured-data nodes through `schemas` when using `ArticleDetailLayout` or `PageShell`.

## Width And Spacing Process

```mermaid
flowchart TD
    Start["Select page composition"] --> Choice{{"Readable detail page?"}}
    Choice -->|"Yes"| ArticleLayout["Use ArticleDetailLayout"]
    Choice -->|"No"| WideChoice{{"Centered wide content?"}}
    WideChoice -->|"Yes"| WideLayout["Use PageShell"]
    WideChoice -->|"No"| FullLayout["Use PageMain"]
    ArticleLayout --> ArticleDefaults["Apply 1280px width and fixed detail spacing"]
    WideLayout --> WideDefaults["Apply 1920px width and page-shell variables"]
    FullLayout --> SectionDefaults["Let full-width sections provide spacing"]
    ArticleDefaults --> Override["Optionally merge caller classes"]
    WideDefaults --> Override
    SectionDefaults --> Override
    Override --> Render["Render one main landmark"]
```

The choice is about composition, not data type. A release note can use the article layout, while a dashboard can use the page shell, regardless of which feature module owns the page content.

## Class Composition And Override Rules

All public components use `cn` to combine defaults with caller-provided classes. This makes the component defaults useful without preventing page-specific adjustments.

For constrained layouts:

1. The component establishes its default width and spacing classes.
2. `contentClassName` is merged onto the content box.
3. Caller-provided utility classes are intended to win when they target the same styling concern, particularly padding.

For `PageMain`:

1. The component establishes `bg-ods-bg`.
2. `className` is merged onto the `main` element.
3. The caller controls section width, spacing, and any additional surface styling.

The page-shell CSS-variable mechanism applies only to `PageShell`. Setting `--page-shell-*` variables does not change the fixed spacing of `ArticleDetailLayout`.

## Height And Footer Behavior

None of the three components adds `min-h-screen`. This is intentional. The application root supplies the page-level flex and viewport-height behavior, allowing the site chrome to push the footer to the bottom on short pages. Adding another viewport-height rule inside these components could create dead space when a shell appears above sibling content.

This rule has two practical consequences:

- Consumers should not rely on the layout component to fill the viewport.
- Consumers should not add a second full-height wrapper merely to compensate for the absence of `min-h-screen`.

## Accessibility And Semantic Structure

The module provides a semantic `main` landmark, but it does not assign an accessible name, heading, or landmark relationship. Consumers should therefore:

- Provide an appropriate page heading within `children`.
- Avoid nesting another `main` landmark inside a layout component.
- Use `PageMain` when full-width sections already define their own composition.
- Keep page-level structured data separate from visible content while using the `schemas` prop where appropriate.

The content `div` in `PageShell` and `ArticleDetailLayout` is a styling wrapper, not an additional semantic region.

## Integration Guidance

Choose the component according to the outer page shape:

- Use `ArticleDetailLayout` for long-form reading experiences and detail pages where line length and predictable hub padding matter.
- Use `PageShell` for wide, centered experiences that should participate in host-controlled page-shell spacing.
- Use `PageMain` for full-width pages whose individual sections own their padding and width.

Keep page-specific rendering in the consumer. Article markdown, authors, media, release metadata, related content, and action controls should remain children of the selected layout rather than being coupled to this module.

## Operational Considerations

### Embedded Consumers

When `PageShell` is embedded inside another layout, set page-shell CSS custom properties on an ancestor of the shell. The variables are intentionally inherited, so each embedded subtree can use different host-grid values without a global mutation or prop threading.

### Per-Instance Adjustments

Use `contentClassName` for a one-off article width or padding adjustment. Prefer the shared defaults for pages that follow the standard detail layout, because changing padding can affect responsive readability and alignment with neighboring content.

### Structured Data

Pass structured-data nodes through `schemas` only on components that expose that prop. `PageMain` is not a structured-data container; a consumer using it must place any page metadata through its own surrounding composition.

## Testing Considerations

Tests for consumers or the library should verify the observable contract rather than implementation details:

- Each public component renders one `main` landmark.
- `ArticleDetailLayout` applies the `1280px` maximum-width and fixed responsive padding defaults.
- `PageShell` applies the `1920px` maximum-width and `page-shell-content` marker.
- `PageMain` does not add a constrained content box.
- Supplied `schemas` render before the constrained content children.
- Caller class names are merged onto the intended element.
- No component adds `min-h-screen`.
- Children are rendered exactly once.

## Summary

Layout Article Detail is a deliberately thin layout boundary. It standardizes semantic page landmarks, width constraints, background treatment, schema placement, and class overrides while leaving content and page behavior to the consuming application. Its three public components cover readable detail pages, wide centered pages, and full-width section pages without introducing data-fetching or viewport-height behavior.
