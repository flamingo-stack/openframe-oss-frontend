# Navigation Site Footer

The Navigation Site Footer module provides the reusable footer for platform and marketing surfaces in OpenFrame. It renders an optional closing call-to-action band, brand identity, social and status links, responsive navigation columns, and a legal row from a single `SiteNav` configuration.

The implementation is supplied by the OpenFrame Frontend Core artifact consumed by this application. The source file is [site-footer.tsx in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/site-footer.tsx).

## Purpose And Scope

Navigation Site Footer centralizes the structure and responsive behavior of a site's lower navigation surface. Its responsibilities are to:

- Translate `SiteNav` data into a consistent footer layout.
- Render an optional closing-band heading, subheading, primary CTA, and secondary CTA.
- Present the platform logo, optional name, tagline, social links, system status, and host-provided brand content.
- Render configured footer link groups with desktop columns and mobile accordions.
- Render copyright text, legal notes, and legal links.
- Preserve footer links in the document while allowing mobile groups to fold visually.
- Allow host applications to replace link, CTA, social, and brand rendering without duplicating the footer layout.

The module does not fetch navigation data, perform routing itself, or own application-specific branding. Those concerns are provided through `SiteNav`, the supplied renderers, and host-provided React nodes.

## Module Architecture

`SiteFooter` is a client component because each accordion column owns local open state. Most of its content is declarative: the `nav` object supplies the data, while a small set of props supplies visual or host-specific overrides.

```mermaid
flowchart LR
    App["Host Application"] --> Footer["SiteFooter"]
    Footer --> Config["SiteNav Configuration"]
    Footer --> Band["Closing Band"]
    Footer --> Brand["Brand Column"]
    Footer --> Columns["Footer Columns"]
    Footer --> Legal["Legal Row"]
    Columns --> Column["FooterColumn"]
    Column --> NavItem["NavItemRow"]
    Brand --> Social["SocialIconRow"]
    Brand --> LinkRenderer["Site Navigation Link Renderer"]
    Band --> Button["Button"]
```

### Core Components

#### `SiteFooter`

`SiteFooter` is the public component. It accepts navigation data and optional rendering overrides, computes the closing-band actions and social row, and composes the four visible footer regions.

#### `SiteFooterProps`

`SiteFooterProps` is the public input contract. It combines required content with extension points for applications that have their own navigation rules, platform branding, or CTA components.

#### `FooterColumn`

`FooterColumn` is an internal component that renders one `NavGroup`. It maps group links to `NavItemRow` items and, when mobile folding is enabled, manages the group's `open` state with `aria-expanded` and `aria-controls`.

## Input Model

The required inputs are:

| Prop | Type | Purpose |
| --- | --- | --- |
| `nav` | `SiteNav` | Supplies closing-band data, brand data, footer columns, and legal content. |
| `logo` | `React.ReactNode` | Renders the platform logo in the brand column. |

Optional inputs are:

| Prop | Type | Purpose |
| --- | --- | --- |
| `name` | `React.ReactNode` | Displays a string wordmark beside the logo or renders a custom node unchanged. |
| `renderLink` | `SiteNavLinkRenderer` | Replaces the default site-navigation link renderer. |
| `cta` | `React.ReactNode` | Supplies the primary closing-band CTA when `nav.primaryCta` is `trial` or `waitlist`. |
| `secondaryCta` | `React.ReactNode` | Replaces the default closing-band secondary button. |
| `social` | `React.ReactNode` | Replaces the generated compact social row. |
| `brandExtra` | `React.ReactNode` | Adds host content below the tagline and social links. |
| `backgroundClassName` | `string` | Replaces the default `bg-ods-bg` background class. |
| `year` | `number` | Overrides the generated current year in the copyright line. |

`year` defaults to `new Date().getFullYear()`. The component does not validate `SiteNav`; callers are responsible for supplying a structurally valid navigation model.

## Rendered Regions

### Closing Band

When `nav.closingBand` exists, the footer begins with a bordered band containing:

- `closingBand.heading` as an `h2`.
- `closingBand.subheading` as supporting text.
- A primary action.
- An optional secondary action.

The primary action follows this resolution order:

1. If `nav.primaryCta` is an object, the component creates an accent `Button` from its `href` and `label`.
2. If `nav.primaryCta` is `none`, no primary action is rendered.
3. Otherwise, the component renders the supplied `cta` node, or nothing when `cta` is absent.

The secondary action is rendered only when `closingBand.secondary` exists. A supplied `secondaryCta` takes precedence. Otherwise, the component creates an outline `Button`, using `navLinkLabel` for its text and honoring the link's `external` flag.

```mermaid
flowchart TD
    Start["Closing Band Present"] --> Primary["Resolve Primary CTA"]
    Primary --> Object["Primary CTA Is Link Object"]
    Primary --> None["Primary CTA Is none"]
    Primary --> Slot["Primary CTA Is trial or waitlist"]
    Object --> Accent["Render Accent Button"]
    None --> NoPrimary["Render No Primary Action"]
    Slot --> Provided["Render Supplied cta Node"]
    Start --> Secondary["Resolve Secondary CTA"]
    Secondary --> Exists["Secondary Link Exists"]
    Secondary --> Missing["No Secondary Link"]
    Exists --> Override["secondaryCta Supplied"]
    Exists --> Default["Render Default Outline Button"]
    Missing --> NoSecondary["Render No Secondary Action"]
```

### Brand Column

The brand column renders in this order:

1. Logo and optional name.
2. `nav.brand.tagline`.
3. Social links.
4. An optional external system-status link.
5. The optional `brandExtra` node.

A string `name` becomes the default wordmark presentation. A non-string node is rendered as supplied, which supports platform-specific styled names.

The generated social row combines `nav.brand.social` with `nav.brand.feeds` when feeds are present. It converts those entries through `siteNavSocialLinks` and renders them with `SocialIconRow` in compact mode. A supplied `social` node bypasses this generated row entirely.

When `nav.brand.statusUrl` is present, the component uses `renderLink` to render an external link with a green status indicator and the label `System status`.

### Footer Navigation Columns

If `nav.footerColumns` is empty, no footer navigation element is rendered. Otherwise, the component renders a `nav` element with the accessible label `Footer` and creates one `FooterColumn` per group.

The number of groups controls the responsive layout:

- One or two groups use a two-column mobile layout and desktop column mappings.
- More than two groups use one mobile column, with each group folded into an accordion below the `md` breakpoint.
- Desktop layouts use literal Tailwind class mappings for one through six columns.
- Seven or more groups use the six-column mapping as the upper layout bound.

The group title is not rendered as a heading. On mobile, it is a button that controls the group's list. From the `md` breakpoint, it becomes a plain paragraph label. This avoids adding a large set of page-outline headings for navigational link groups.

Every link list remains in the DOM. A closed mobile accordion hides the list with CSS, while desktop always displays the list. This supports link discovery by crawlers and keeps the navigation model present regardless of the mobile visual state.

```mermaid
flowchart LR
    Groups["nav.footerColumns"] --> Count["Count Groups"]
    Count --> Few["Two or Fewer"]
    Count --> Many["More Than Two"]
    Few --> Grid["Responsive Grid Columns"]
    Many --> Accordion["Mobile Accordion Groups"]
    Accordion --> MobileButton["Title Button"]
    MobileButton --> State["Local Open State"]
    State --> List["Controlled Link List"]
    Grid --> Desktop["Desktop Column Mapping"]
```

### Legal Row

The final row is text-oriented rather than a navigation landmark. It contains:

- A copyright string formed from `year` and `nav.legal.company`.
- Optional legal notes joined with a centered dot separator.
- Legal links rendered through `NavItemRow` and the configured `renderLink` function.

Legal links receive accent-colored link styling so they remain visually identifiable as links against the secondary text treatment.

## Responsive Behavior

The footer uses breakpoint-specific layout classes rather than JavaScript viewport detection.

| Area | Small Viewports | `md` And Above | `lg` And Above |
| --- | --- | --- | --- |
| Closing band | Stacked content and actions | Heading and actions in a row | Same row layout with wider spacing |
| Brand and columns | Stacked vertically | Still stacked | Brand column and navigation columns in a row |
| Footer groups | Two-column grid for up to two groups; otherwise accordion | Group lists become visible; accordion title becomes a label | Desktop column count expands through the explicit mapping |
| Legal row | Stacked copyright and links | Horizontal alignment | Horizontal alignment |

`ACCORDION_OVER` is set to `2`, so three or more footer groups activate the mobile accordion behavior.

## Navigation And Data Flow

The module is a presentation boundary. Navigation data flows in from the host, is split into semantic regions, and is converted into links or buttons without network calls.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Footer as SiteFooter
    participant Group as FooterColumn
    participant Renderer as Link Renderer
    participant User as Visitor
    Host->>Footer: Provide SiteNav and rendering slots
    Footer->>Footer: Resolve CTA and social fallbacks
    Footer->>Group: Pass each NavGroup
    Group->>Renderer: Render each navigation link
    Footer-->>User: Display footer regions
    User->>Group: Activate mobile group button
    Group->>Group: Toggle open state
    Group-->>User: Show or hide the group list
    User->>Renderer: Select a navigation link
    Renderer-->>User: Apply host navigation behavior
```

## Accessibility Characteristics

The implementation includes several accessibility-oriented details:

- The closing-band heading is an `h2`, giving the optional CTA region a meaningful content heading.
- The footer navigation has `aria-label="Footer"`.
- Mobile group controls expose `aria-expanded` and `aria-controls`.
- Each accordion list has a stable ID based on its group ID.
- The chevron icon is marked `aria-hidden` because it communicates state already exposed by the button.
- The system-status dot is decorative and marked `aria-hidden`.
- Navigation links are rendered through the shared link renderer, allowing the host to preserve its routing and external-link semantics.
- Focus styling is applied to interactive navigation controls through `NAV_FOCUS_CLASS`.

The module does not itself add landmark labels to the brand or legal regions; consumers should keep the supplied logo, custom nodes, and link renderers accessible.

## Styling And Theming

The component uses OpenFrame Design System tokens and utility classes for spacing, color, borders, typography, and responsive layout. The outer footer defaults to `bg-ods-bg` and uses `backgroundClassName` when a host needs another opaque background surface.

Important styling contracts include:

- `border-ods-border` separates the footer, closing band, and legal row.
- `text-ods-text-primary`, `text-ods-text-secondary`, and `text-ods-text-muted` define text hierarchy.
- `text-ods-accent` identifies legal links.
- `text-h2`, `text-h4`, `text-h5`, `text-h6`, and `text-wordmark` provide typography roles.
- Spacing uses `var(--spacing-system-*)` tokens rather than hard-coded application-specific values.
- `DESKTOP_COLUMNS` contains complete class strings so Tailwind's scanner can discover the responsive grid classes.

The footer is positioned with a high stacking order (`z-[44]`) and spans the available width. Consumers changing the background should preserve sufficient contrast for primary, secondary, muted, and accent text.

## Extension Points

### Custom Link Rendering

Use `renderLink` when the application needs custom routing, analytics, external-link handling, or a platform-specific anchor component. The same renderer is used for status and legal links, while navigation groups pass their links through `NavItemRow`.

### Custom CTA Rendering

Use `cta` for a host-specific primary action when the navigation model selects a trial or waitlist CTA. Use `secondaryCta` when the default secondary link button must be replaced by a host-owned action or a cross-platform navigation rule.

### Custom Social Rendering

Use `social` to replace the generated compact row. This is appropriate when the host needs custom analytics, a different social presentation, or additional non-social controls in that position.

### Brand Additions

Use `brandExtra` for content that belongs below the tagline and social/status links, such as a host-provided badge or supporting brand content. The slot is rendered inside the brand column and does not alter the navigation-column layout.

## Operational Considerations

- Keep `group.id` values unique within `nav.footerColumns`; they become part of accordion list IDs.
- Keep navigation link IDs unique within their groups so React keys remain stable.
- Supply a deterministic `year` when rendering snapshots or historical pages.
- Provide `cta` whenever `nav.primaryCta` is a symbolic value such as `trial` or `waitlist`; otherwise the primary action intentionally renders empty.
- Treat `backgroundClassName` as an opaque surface contract. A transparent or low-contrast replacement can undermine the text and border tokens.
- When changing footer group counts, account for the behavior change from a normal grid to mobile accordions.
- Prefer the shared `renderLink` and `NavItemRow` pathways rather than embedding application-specific anchors in navigation data.

## Testing Guidance

Tests for this module should verify behavior at the component boundary rather than implementation details alone. Useful cases include:

1. Renders the brand logo, string wordmark, tagline, and legal company.
2. Uses a custom node unchanged when `name` is not a string.
3. Renders no closing band when `nav.closingBand` is absent.
4. Resolves object, `none`, and symbolic primary CTA modes correctly.
5. Gives `secondaryCta` and `social` precedence over their generated fallbacks.
6. Includes feeds in the generated footer social row.
7. Renders and labels the external system-status link when `statusUrl` exists.
8. Omits the footer navigation landmark when no footer columns exist.
9. Switches to accordion behavior for more than two groups.
10. Updates `aria-expanded` and list visibility when a mobile group button is activated.
11. Renders legal notes with the expected separator and legal links through the custom renderer.
12. Uses the current year by default and the supplied year when overridden.

## Dependency Summary

The module is part of the `@flamingo-stack/openframe-frontend-core` artifact, consumed by this frontend at the pinned package preview version recorded for the repository. Its direct composition dependencies shown in the implementation are:

- Navigation types `NavGroup` and `SiteNav`.
- The `cn` class-name utility.
- The generated down-chevron icon.
- `SocialIconRow` and `siteNavSocialLinks`.
- The shared `Button` component.
- `NavItemRow`.
- `defaultRenderSiteNavLink`, `NAV_FOCUS_CLASS`, `navLinkLabel`, and `SiteNavLinkRenderer`.

The component is therefore best understood as an application-facing composition layer over the shared navigation, button, social, and link primitives, rather than as an independent navigation data source.

## Source Reference

For the authoritative implementation and current prop behavior, see [site-footer.tsx in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/site-footer.tsx).
