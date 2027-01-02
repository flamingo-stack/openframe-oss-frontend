# By Flamingo Ui

The By Flamingo Ui module provides the shared `ByFlamingo` React component used to credit Flamingo alongside a product name or beneath an application's sign-in form. It centralizes the byline's wording, brand mark, typography, spacing, responsive sizing, navigation behavior, and accessibility defaults so every product lockup renders consistently.

The module is implemented in the OpenFrame OSS Library and consumed by applications through the `@flamingo-stack/openframe-frontend-core` artifact. The frontend pins that artifact to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Module Scope

By Flamingo Ui is intentionally small. Its public surface contains:

- `ByFlamingo`, a client-side React component that renders the complete byline.
- `ByFlamingoProps`, the prop contract for controlling copy, presentation, linking, and custom classes.
- An internal size configuration that defines the `caption` and `footer` visual variants.

The implementation does not fetch data, manage application state, or contact a backend. It derives the displayed brand name from the shared `BRAND_NAME` constant and resolves the destination for the optional link through the platform-domain configuration.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Application Component"] --> Byline["ByFlamingo Component"]
    Byline --> SizeConfig["Internal Size Configuration"]
    Byline --> BrandIdentity["BRAND_NAME"]
    Byline --> MarkIcon["Flamingo Mark Icon"]
    Byline --> SiteNavigation["Site Navigation Link Context"]
    SiteNavigation --> PlatformUrl["Flamingo Platform URL"]
    Byline --> Typography["Shared Span Typography"]
    Byline --> ClassNames["Class Name Utility"]
```

The component is an adapter between product-facing presentation needs and shared platform primitives:

- The internal size configuration supplies the visual contract for each supported placement.
- `FlamingoMarkIcon` renders the logo mark as an icon rather than as image-based wordmark artwork.
- `BRAND_NAME` supplies the Flamingo name as text, allowing a branding or typography change to propagate without replacing artwork.
- `useSiteNavLink` supplies the host application's navigation-link implementation when the byline is linked.
- `getPlatformUrl('flamingo')` resolves the Flamingo destination using platform-domain configuration.
- `Span` and `cn` keep typography and class composition aligned with the rest of the component library.

## Component Responsibilities

### ByFlamingo

`ByFlamingo` renders an inline, non-wrapping byline consisting of three conceptual parts:

1. Lead text, such as `by` or `Powered by`.
2. Flamingo's mark.
3. Flamingo's brand name as text.

The mark and name can be rendered as a navigation link when `linked` is enabled. The outer byline remains a shared typography element, while the linked portion receives hover and keyboard-focus styling from the navigation system.

### ByFlamingoProps

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `lead` | `string` | `by` | Text rendered before the Flamingo mark. Sign-in screens can use `Powered by`. |
| `size` | `caption` or `footer` | `caption` | Selects the placement-specific tone, spacing, mark size, and name typography. |
| `compact` | `boolean` | `false` | Prevents a footer mark from growing at the medium breakpoint. It affects the `footer` variant only. |
| `linked` | `boolean` | `false` | Makes the Flamingo mark and name an external site-navigation link. |
| `className` | `string` | none | Adds classes to the outer byline element. |

The component accepts no children. Consumers customize the visible lead and presentation through props rather than replacing internal brand elements.

## Visual Variants

The `size` prop selects one of two internal configurations.

### Caption Variant

The `caption` variant is intended for a product lockup, such as a product name accompanied by a quiet credit. It uses:

- Muted text tone.
- Extra-extra-small spacing between the mark and name.
- A small `size-3` mark.
- The heading font for the brand name.
- The default behavior of retaining the small mark at all widths.

### Footer Variant

The `footer` variant is intended for the bottom of an application's sign-in screen. It uses:

- Secondary text tone.
- Extra-small spacing between the mark and name.
- A `h-4 w-4` mark by default.
- The wordmark font for the brand name.
- A current-text-color mark so the footer credit follows the surrounding text color.

Unless `compact` is enabled, the footer mark grows to `md:h-5 md:w-5` at the medium breakpoint. This responsive expansion is suppressed by `compact`.

## Rendering Flow

```mermaid
flowchart TD
    Start["Receive ByFlamingo Props"] --> Defaults["Apply Defaults"]
    Defaults --> Lookup["Read Caption or Footer Configuration"]
    Lookup --> BuildMark["Build Mark and Brand Name"]
    BuildMark --> LinkDecision{{"Linked?"}}
    LinkDecision -->|"No"| PlainBrand["Render Brand Content Directly"]
    LinkDecision -->|"Yes"| ResolveLink["Resolve Flamingo URL and Host Navigation Link"]
    ResolveLink --> LinkedBrand["Render Brand Content Inside Focusable Link"]
    PlainBrand --> Outer["Render Lead and Brand in Non-Wrapping Byline"]
    LinkedBrand --> Outer
    Outer --> Complete["Return Byline"]
```

The rendering sequence is deterministic:

1. Destructure props and apply the defaults for `lead`, `size`, `compact`, and `linked`.
2. Select the configuration associated with the requested size.
3. Create the mark and brand-name fragment.
4. If `linked` is false, place that fragment directly after the lead text.
5. If `linked` is true, resolve the Flamingo platform URL and pass link metadata to the site navigation link renderer.
6. Apply the selected tone, spacing, responsive mark classes, and optional caller-provided classes to the outer byline.

## Component Interaction

```mermaid
sequenceDiagram
    participant Consumer as Application Component
    participant Byline as ByFlamingo
    participant Identity as Platform Identity
    participant Domains as Platform Domains
    participant Navigation as Site Navigation Context
    participant UI as Shared UI Primitives

    Consumer->>Byline: Provide presentation props
    Byline->>Identity: Read BRAND_NAME
    Byline->>UI: Render Flamingo mark and Span
    alt linked is true
        Byline->>Domains: Resolve Flamingo platform URL
        Byline->>Navigation: Create host navigation link
        Navigation-->>Byline: Return linked brand content
    else linked is false
        Byline-->>Byline: Keep brand content unlinked
    end
    Byline-->>Consumer: Return inline byline
```

The link is applied only to the mark and brand name. The lead text remains outside the link, which preserves the intended credit wording and avoids making the entire byline an interactive target.

## Linking Behavior

When `linked` is enabled, the component passes the following link intent to the host navigation system:

- Destination: the URL returned by `getPlatformUrl('flamingo')`.
- External navigation: enabled.
- Target platform: `flamingo`.
- Link layout: inline-flex, with inherited gap spacing.
- Interaction: a color transition on hover.
- Focus treatment: `NAV_FOCUS_CLASS` from the shared site-navigation implementation.

The component deliberately delegates link rendering to `useSiteNavLink`. This allows the host application to preserve its navigation conventions instead of hard-coding a raw anchor implementation. Callers should also avoid nesting a linked `ByFlamingo` inside another link because the component owns the interactive link around the mark and name.

When `linked` is disabled, no navigation context is needed for the visible result and the mark and name remain plain content.

## Accessibility And Semantics

The implementation includes several accessibility-oriented defaults:

- The Flamingo mark is rendered with `aria-hidden="true"` because the adjacent `BRAND_NAME` text provides the readable brand name.
- The linked mode uses the shared navigation focus class rather than omitting keyboard focus styling.
- The byline uses `whitespace-nowrap` so the lead, mark, and brand name remain a single credit unit.
- The brand name is text from `BRAND_NAME`, not a picture of text, so it remains available to assistive technology and responds to typography changes.
- The link is limited to the mark and name, producing a focused interactive target without making surrounding layout content interactive.

The host application remains responsible for supplying a meaningful surrounding context and for ensuring that `SiteNavLinkProvider` is configured wherever linked rendering is used.

## Data And State Boundaries

By Flamingo Ui has no local state and no asynchronous behavior.

| Concern | Behavior |
| --- | --- |
| Brand identity | Read synchronously from `BRAND_NAME`. |
| Destination | Resolved synchronously through `getPlatformUrl('flamingo')` when linking is requested. |
| Navigation | Delegated to the current site navigation link context. |
| Styling | Derived from the selected size, `compact`, `linked`, and `className` props. |
| Network access | None performed by the component. |
| Persistence | None. |

This makes the component safe to use in product lockups, authentication screens, and other static or server-driven layouts, subject to the client-side context required by its implementation.

## Usage Patterns

### Product Lockup

Use the default caption presentation for a product credit. Set `linked` to true when the product lockup should lead to Flamingo's site through the host navigation provider.

```tsx
<ByFlamingo linked />
```

### Sign-In Footer

Use the footer presentation and change the lead text for a sign-in screen. Set `linked` according to the host application's navigation policy.

```tsx
<ByFlamingo lead="Powered by" size="footer" />
```

### Compact Footer

Use `compact` when the footer must keep the smaller mark at medium and larger widths.

```tsx
<ByFlamingo lead="Powered by" size="footer" compact />
```

### Custom Layout Class

Use `className` for layout-specific adjustments while retaining the component's built-in visual contract.

```tsx
<ByFlamingo className="justify-center" />
```

## Integration Considerations

- Import the component from the OpenFrame frontend core package or from the library's UI export surface used by the consuming application. The implementation source is provided below for exact export and build details.
- Use `caption` beside a product name and `footer` beneath an application sign-in form.
- Prefer the shared `BRAND_NAME` output rather than recreating the Flamingo wordmark in application code.
- Use `linked` only where the host application has the required site navigation context and where navigating to Flamingo's site is appropriate.
- Do not wrap a linked byline in another link.
- Use `compact` only when the responsive footer mark growth is undesirable; it has no practical effect on the caption variant.
- Keep custom classes additive. Replacing the component's spacing or typography classes can make the two placement variants visually inconsistent.

## Source Reference

The implementation is supplied by the OpenFrame OSS Library:

[By Flamingo source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/by-flamingo.tsx)

The consuming frontend repository is [OpenFrame OSS Frontend](https://github.com/flamingo-stack/openframe-oss-frontend).