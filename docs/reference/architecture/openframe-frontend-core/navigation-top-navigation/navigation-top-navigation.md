# Navigation Top Navigation

The Navigation Top Navigation module provides the shared, client-side header shell used by OpenFrame console and marketing or hub experiences. It owns the top bar's geometry, responsive zone layout, borders, background, and size-dependent cell dimensions while leaving the actual controls to the consuming application.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's web application. The source file is [`top-navigation.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/top-navigation.tsx).

## Purpose And Scope

Navigation Top Navigation is intentionally a presentation shell rather than a complete navigation system. It establishes a stable row of optional zones:

- **Leading** — raw cells such as a mobile burger control or an administrative sidebar toggle.
- **Logo** — an optional responsive logo area with configurable spacing.
- **Center** — a responsive middle region for marketing links or global search.
- **CTA** — an optional right-aligned call-to-action area without dividers.
- **Side Actions** — raw trailing cells such as time tracking, notifications, user identity, or Mingo controls.
- **Children** — an escape hatch for additional content rendered after side actions.

The component does not decide which controls are mounted, how navigation links work, or how individual cells draw their dividers. Those responsibilities remain with the caller so different products can share the same shell without sharing the same controls.

## Module Position In The Frontend

The component belongs to the navigation portion of the shared frontend-core library. It is published as part of `@flamingo-stack/openframe-frontend-core`, pinned by this application to the preview artifact version `0.0.977`. At runtime, the application composes the library component with its own navigation controls and route configuration.

```mermaid
flowchart LR
    App["OpenFrame Web Application"] --> Core["openframe-frontend-core artifact"]
    Core --> Top["TopNavigation"]
    Top --> Zones["Leading, logo, center, CTA, side actions"]
    Zones --> Controls["Consumer-provided navigation controls"]
    Top --> Styles["Tailwind classes and ODS design tokens"]
```

The component is related conceptually to the library's application-header and site-header consumers, but this document does not duplicate those consumers' behavior. Navigation Top Navigation supplies their common bar shell; each consumer supplies its own cells, links, actions, and background choices.

## Architecture Overview

`TopNavigation` is a functional React component marked `'use client'`. Its implementation has three layers:

1. **Public contract** — `TopNavigationProps` extends `React.HTMLAttributes<HTMLElement>` and exposes optional content zones plus layout controls.
2. **Static layout maps** — size and breakpoint maps convert semantic options into complete Tailwind class strings.
3. **Shell renderer** — a header element combines the base bar classes, conditionally renders logo and CTA wrappers, always renders the center spacer, and passes raw cell content through unchanged.

```mermaid
flowchart TD
    Props["TopNavigationProps"] --> Maps["Size and breakpoint class maps"]
    Props --> Content["React node zones"]
    Maps --> Header["Header shell"]
    Content --> Header
    Header --> Geometry["Height, border, background"]
    Header --> Layout["Leading, logo, center, CTA, side actions"]
    Header --> Attributes["Native header attributes"]
```

### Core Components

| Component | Responsibility |
| --- | --- |
| `TopNavigation` | Renders the complete top-navigation shell and zone layout. |
| `TopNavigationProps` | Defines content zones, responsive behavior, appearance options, and inherited HTML attributes. |
| `TopNavigationCenterBreakpoint` | Restricts the center-zone breakpoint choice to `md` or `lg`. |
| `TopNavigationSize` | Restricts bar sizing to `small` or `big`. |
| `SIZE_CLASSES` | Maps `small` to a 56px bar and `big` to a 72px bar, and defines the `--top-nav-cell` custom property. |
| `CENTER_VISIBILITY` | Maps `md` or `lg` to the corresponding hidden-until-breakpoint display classes. |
| `LOGO_GROW` | Controls when the logo consumes flexible space. |
| `hasContent` | Prevents `null`, `undefined`, and `false` nodes from creating optional wrappers. |

## Zone Layout And Ownership

The header renders zones in a fixed order. The shell owns the placement of wrappers it creates, while raw leading and side-action nodes retain ownership of their own dimensions and dividers.

```mermaid
flowchart LR
    Leading["leading: raw cells"] --> Logo["logo: optional wrapper"]
    Logo --> Center["center: responsive flex spacer"]
    Center --> Cta["cta: optional padded wrapper"]
    Cta --> Actions["sideActions: raw cells"]
    Actions --> Children["children: optional extension"]
```

### Leading Cells

`leading` is rendered directly as the first content in the header. The component does not wrap or style it. This supports controls whose width, focus treatment, and trailing divider are defined by the cell itself. Consumers should preserve the cell-based ODS convention and place `border-r border-ods-border` on leading cells that need a divider.

### Logo Zone

When `logo` is content, the component creates a full-height, shrinkable wrapper with `min-w-0` and centered alignment. Its default padding is responsive:

- Mobile: system medium padding on all sides.
- At `md`: vertical padding is removed and left padding becomes system large.
- At `lg`: left padding becomes system extra-extra-large, creating an inset that mirrors the leading menu-cell width.

The `logoClassName` prop can add or override consumer-specific classes. The logo zone grows with `flex-1` below the selected center breakpoint and stops growing at that breakpoint, allowing the center zone to become the flexible region.

### Center Zone

The center wrapper is always rendered, including when `center` is empty. This is important because it preserves the bar's spacer geometry and keeps right-side controls aligned consistently. It is hidden below the selected breakpoint and becomes a centered, flexible region at or above that breakpoint.

The `centerBreakpoint` option changes both center visibility and logo growth:

| Value | Center visibility | Logo growth | Intended use |
| --- | --- | --- | --- |
| `lg` | Hidden below `lg`; flex at `lg` and above | Logo grows below `lg`; content-sized at `lg` and above | Desktop-only marketing or hub navigation; default behavior |
| `md` | Hidden below `md`; flex at `md` and above | Logo grows below `md`; content-sized at `md` and above | Console headers that expose global search earlier |

### CTA Zone

When `cta` has content, it is wrapped in a non-shrinking, full-height flex container with system medium horizontal padding. The zone is right-aligned by the preceding flexible center region and intentionally has no divider. `ctaClassName` provides additional styling control.

### Side Actions And Children

`sideActions` is rendered raw after the CTA. This allows each action cell to own its leading divider, commonly `border-l border-ods-border`, and its own square width. `children` is rendered last as an extension point for consumers that need content outside the named zones.

## Responsive Behavior

The component uses complete literal class strings in its maps so Tailwind's scanner can discover every responsive class. The bar height itself is fixed across breakpoints; only visibility, flex ownership, and padding change.

```mermaid
flowchart TD
    Start["Render TopNavigation"] --> Size["Apply selected fixed bar size"]
    Size --> Mobile["Below center breakpoint: center hidden"]
    Mobile --> LogoFlex["Logo may grow into remaining space"]
    LogoFlex --> Breakpoint["Reach md or lg breakpoint"]
    Breakpoint --> CenterVisible["Center becomes visible and flexible"]
    CenterVisible --> LogoFixed["Logo shrinks to content width"]
    LogoFixed --> ActionsRight["CTA and side actions remain at right edge"]
```

The `mobileTopBorder` option adds `border-t` below `md` and removes it at `md` and above. The bottom border is always present. This gives the ODS bar its mobile top edge without adding a desktop top edge.

## Sizing And Design Tokens

The `size` option selects one of two fixed geometry definitions:

| Size | Header height | `--top-nav-cell` | Typical role |
| --- | ---: | ---: | --- |
| `small` | 56px | 3.5rem | Console header |
| `big` | 72px | 4.5rem | Marketing or hub header |

The custom property is placed on the header so descendant controls, including `HeaderButton`-style cells or custom cells, can use the same square-cell width without receiving the selected size independently. The shell does not itself set every cell's width; that remains a cell responsibility.

The default background is `bg-ods-card`. Consumers can replace it with `backgroundClassName`, but the background should remain opaque when the bar is sticky. A translucent class requires a deliberate backdrop-blur strategy in the consuming header and is not supplied automatically by this module.

## Rendering And Data Flow

Navigation Top Navigation does not fetch data or transform domain records. Its data flow is purely compositional: callers provide React nodes, the shell chooses wrappers based on presence, and native attributes are forwarded to the resulting header.

```mermaid
sequenceDiagram
    participant Consumer as Consumer Header
    participant Top as TopNavigation
    participant Browser as Browser Layout
    Consumer->>Top: Provide zones, size, breakpoint, and classes
    Top->>Top: Resolve static class maps
    Top->>Top: Omit empty logo and CTA wrappers
    Top->>Browser: Render header with responsive zones
    Browser-->>Consumer: Display controls in shared bar geometry
```

The `hasContent` helper treats `null`, `undefined`, and `false` as absent. Other React node values, including zero-length strings or numeric values, are considered content and are passed through. This behavior keeps optional wrappers from appearing for common conditional-rendering results while avoiding additional assumptions about what constitutes valid consumer content.

## Public API Reference

### `TopNavigation`

```typescript
TopNavigation(props: TopNavigationProps): JSX.Element
```

`TopNavigation` accepts all standard `React.HTMLAttributes<HTMLElement>` properties in addition to its module-specific props. Attributes such as `id`, `aria-*`, `data-*`, and event handlers are forwarded to the rendered header after the component's own class composition.

### `TopNavigationProps`

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `leading` | `React.ReactNode` | — | Raw leading cells, rendered first. |
| `logo` | `React.ReactNode` | — | Optional logo content in a responsive wrapper. |
| `logoClassName` | `string` | — | Additional classes for the logo wrapper. |
| `center` | `React.ReactNode` | — | Center content; its wrapper is rendered even when empty. |
| `centerClassName` | `string` | — | Additional classes for the center wrapper. |
| `centerBreakpoint` | `'md' \| 'lg'` | `'lg'` | Breakpoint where the center appears and logo stops growing. |
| `cta` | `React.ReactNode` | — | Optional right-aligned CTA in a padded wrapper. |
| `ctaClassName` | `string` | — | Additional classes for the CTA wrapper. |
| `sideActions` | `React.ReactNode` | — | Raw trailing action cells. |
| `backgroundClassName` | `string` | `bg-ods-card` | Background class for the bar. |
| `mobileTopBorder` | `boolean` | `true` | Adds the mobile-only top border. |
| `size` | `'small' \| 'big'` | `'small'` | Selects fixed height and cell-width custom property. |
| `className` | `string` | — | Additional classes for the header itself. |
| `children` | `React.ReactNode` | — | Additional content rendered after side actions. |

## Usage Pattern

A consumer composes the shell by supplying its own cells and controls. The example below illustrates the intended ownership boundaries without prescribing a specific application route or control implementation.

```tsx
<TopNavigation
  leading={<LeadingCells />}
  logo={<BrandMark />}
  center={<GlobalSearch />}
  centerBreakpoint="md"
  cta={<PrimaryAction />}
  sideActions={<TrailingActionCells />}
  aria-label="Primary navigation"
/>
```

For a marketing-oriented header, consumers can select the larger bar and retain the default desktop-only center region:

```tsx
<TopNavigation
  size="big"
  logo={<MarketingLogo />}
  center={<MarketingLinks />}
  cta={<ContactAction />}
  sideActions={<AccountActions />}
/>
```

These examples show composition only. The actual cell components, route targets, labels, permissions, and action behavior belong to the consuming application or to other shared navigation modules.

## Interaction And Accessibility Considerations

The shell itself is a semantic `header`, which gives assistive technology a structural landmark. It does not generate interactive elements, labels, focus management, or link semantics. Consumers must therefore:

- Give the header an accessible name when the page contains multiple navigation landmarks, typically through an `aria-label` or an associated heading.
- Provide accessible names for icon-only leading and side-action controls.
- Preserve keyboard focus behavior in the supplied cells.
- Ensure responsive hiding does not leave duplicate controls simultaneously exposed to assistive technology.
- Keep clickable logos wrapped in an appropriate link at the consumer level, as indicated by the `logo` prop documentation.
- Keep dividers decorative and separate from the accessible names of neighboring controls.

## Styling And Class Composition

Class composition is performed through the shared `cn` utility. The base header classes are combined with size classes, the optional mobile top border, the selected background, and the caller's `className`. Zone wrappers use the same approach for their local class overrides.

The component deliberately uses literal Tailwind class maps rather than dynamically interpolated class fragments. This avoids missing responsive classes during Tailwind scanning and makes the supported breakpoint and size combinations explicit in the source.

## Extension And Maintenance Guidelines

When changing this module:

1. Preserve the fixed zone order unless all consumers are reviewed together.
2. Keep raw leading and side-action nodes raw so cell-level divider ownership remains intact.
3. Update both breakpoint maps when adding a supported center breakpoint.
4. Keep size class strings complete and literal so generated CSS remains available.
5. Verify the `--top-nav-cell` contract with every cell component that consumes it.
6. Treat background opacity as a consumer-level decision for sticky headers.
7. Preserve the always-rendered center wrapper because it supplies layout space even without center content.
8. Test both `mobileTopBorder` states and both size values at mobile, `md`, and `lg` widths.
9. Test empty, conditional, and populated values for `logo`, `cta`, `center`, `sideActions`, and `children`.

## Summary

Navigation Top Navigation is the shared geometric foundation for OpenFrame's top bars. It standardizes fixed bar sizing, ODS token usage, responsive logo and center behavior, optional CTA wrapping, and cell-oriented divider ownership while keeping application-specific navigation controls outside the shell. This separation lets console and marketing experiences share reliable header geometry without forcing them into the same navigation content or interaction model.
