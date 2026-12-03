# Navigation Site Header

The Navigation Site Header module provides the reusable, platform-wide header used by OpenFrame applications. It renders a branded top bar from a `SiteNav` model and coordinates desktop navigation, dropdown and mega-menu panels, responsive mobile controls, authentication links, host-provided actions, the Mingo AI launcher, primary calls to action, and accessibility affordances.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application. The source component is [`SiteHeader`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/site-header.tsx).

## Module Position

Navigation Site Header is a presentation and interaction boundary between application-specific navigation data and the shared OpenFrame navigation primitives. The host application supplies the navigation model and visual or behavioral slots; the shared component owns menu state, active-section resolution, responsive header composition, scroll behavior, and menu-panel rendering.

```mermaid
flowchart LR
    HostApp["Host Application"] --> SiteNav["SiteNav Navigation Model"]
    HostApp --> Slots["Logo, Actions, CTA, and Mobile Slots"]
    SiteNav --> SiteHeader["SiteHeader"]
    Slots --> SiteHeader
    SiteHeader --> TopNavigation["TopNavigation Shell"]
    SiteHeader --> MenuState["useNavMenus"]
    SiteHeader --> ActiveState["useActiveSection"]
    MenuState --> NavPanel["NavPanel"]
    ActiveState --> SiteHeader
    SiteHeader --> MobileSheet["Mobile Navigation Sheet"]
    SiteHeader --> ChatLauncher["Mingo AI Launcher"]
```

## Core Components

The module contains two exported core components from `site-header.tsx`:

| Component | Role |
|---|---|
| `SiteHeader` | Client-side header component that composes the complete top navigation bar and manages interaction state. |
| `SiteHeaderProps` | TypeScript contract for navigation data, host slots, responsive controls, styling, and accessibility configuration. |

The implementation also composes shared primitives from the same library, including `TopNavigation`, `NavPanel`, `HeaderButton`, `MingoAiButton`, `Button`, `EntityIcon`, and the default site-navigation link renderer.

## Responsibilities

The Navigation Site Header has the following responsibilities:

- Render the supplied logo, optionally wrapped in a host-controlled link.
- Render top-level navigation menus and identify the current section from `pathname`.
- Render direct links, dropdown menus, and full-width mega menus according to each menu's shape.
- Coordinate opening, closing, and navigation behavior for menu panels.
- Animate mega-menu handoff based on the previously open mega menu.
- Keep an open menu visible while auto-hide behavior is enabled.
- Hide the desktop menu and sign-in link below the `lg` breakpoint while retaining host actions, the CTA, and Mingo AI launcher.
- Provide an optional mobile menu toggle with valid conditional `aria-controls` behavior.
- Render a configurable Mingo AI launcher before sign-in and host actions.
- Render either a data-driven primary CTA or a host-provided CTA node.
- Provide a keyboard-visible “Skip to content” link.
- Expose stable styling hooks through `data-site-header` and `data-site-signin` attributes.

It does not fetch navigation data, authenticate users, decide permissions, or own the mobile sheet's contents. Those concerns remain with the host application and the supplied navigation/runtime primitives.

## Architecture Overview

`SiteHeader` is a client component because it responds to pathname changes, menu interaction, viewport scrolling, and mobile toggle events. Its layout is delegated to `TopNavigation`, while menu semantics and panel content are delegated to `NavPanel`.

```mermaid
flowchart TD
    Props["SiteHeaderProps"] --> Header["SiteHeader"]
    Header --> Active["Active Section Resolution"]
    Header --> Menus["Menu State and Trigger Props"]
    Header --> Scroll["Optional Scroll Auto-Hide"]
    Header --> Layout["TopNavigation"]
    Layout --> Leading["Leading Cells and Mobile Toggle"]
    Layout --> Logo["Logo Zone"]
    Layout --> Center["Desktop Main Navigation"]
    Layout --> Right["Mingo, Sign In, Actions, and CTA"]
    Layout --> Trailing["Trailing Side Actions"]
    Center --> Direct["Direct Links"]
    Center --> Panels["NavPanel Instances"]
    Menus --> Panels
    Active --> Direct
    Active --> Panels
```

### Data and Slot Boundaries

The header takes a hybrid approach:

- **Data-driven elements:** brand metadata, menus, sign-in link, and primary CTA configuration come from `nav`.
- **Host-rendered elements:** logo, leading cells, actions, CTA override, trailing side actions, and social content are passed as React nodes.
- **Shared behavior:** menu state, active-section matching, focus styling, panel rendering, and assistant launching are provided by the frontend core library.

This boundary allows different OpenFrame surfaces to share the same header behavior while supplying platform-specific branding and controls.

## Navigation Model

The component consumes a `SiteNav` object. The supplied model is expected to provide at least a brand, a menu collection, and optional sign-in and primary CTA information. Each `NavMenu` can represent either a direct link or a menu with panel content.

A menu is treated as a panel menu when it has one or more of the following collections:

- `columns`
- `features`
- `sideLinks`

A menu without panel content is rendered as a direct link only when it has an `href`; otherwise it renders nothing. Panel menus are rendered with a button trigger and a `NavPanel`.

```mermaid
flowchart TD
    NavMenu["NavMenu"] --> HasPanel{{"Has columns, features, or side links?"}}
    HasPanel -->|"No"| HasHref{{"Has href?"}}
    HasHref -->|"Yes"| DirectLink["Direct Navigation Link"]
    HasHref -->|"No"| Omit["Render Nothing"]
    HasPanel -->|"Yes"| Trigger["Menu Trigger Button"]
    Trigger --> Panel["Dropdown or Mega Menu Panel"]
```

### Active Section Presentation

`useActiveSection(nav.menus, pathname)` returns the active menu identifier. The active menu receives:

- `aria-current="page"` for direct-link items and panel triggers.
- An accent text treatment.
- An accent wash and a two-pixel underline.

An open panel additionally receives a hover-like background and primary text treatment. The active state and open state are independent, so a current section can remain highlighted while another menu is open.

## Menu Interaction

The `useNavMenus` hook is initialized with the host pathname and supplies:

- `openId`: the currently open menu identifier, or `null`.
- `close`: a callback used after navigation.
- `getTriggerProps(menu.id)`: trigger accessibility and interaction props.
- `getPanelProps(menu.id)`: panel accessibility and positioning props.

The header passes the pathname into this hook so navigation can close or reconcile menu state when the route changes. Panel links receive `onNavigate={close}` through `NavPanel`.

### Dropdowns and Mega Menus

Non-mega dropdowns are wrapped in a `relative` container so the panel can anchor to its trigger. Mega menus intentionally remain unpositioned at the item wrapper level; `TopNavigation` is `relative`, allowing the mega menu to span the bar beneath the header.

The component tracks the previous menu identifier in `trail`. When the open menu changes, it compares the current and previous positions among mega menus and selects one of three motion modes:

- `open` when there is no comparable previous mega menu.
- `from-end` when moving toward a later mega menu.
- `from-start` when moving toward an earlier mega menu.

This preserves directional continuity as visitors move across adjacent mega-menu triggers.

```mermaid
sequenceDiagram
    participant Visitor
    participant Header as SiteHeader
    participant Hook as useNavMenus
    participant Panel as NavPanel
    Visitor->>Header: Activate a menu trigger
    Header->>Hook: Request trigger props and open state
    Hook-->>Header: Set openId and panel props
    Header->>Header: Compare current and previous mega-menu positions
    Header->>Panel: Render open panel with motion direction
    Visitor->>Panel: Select a navigation item
    Panel->>Header: Invoke onNavigate
    Header->>Hook: Close the active menu
```

## Responsive Behavior

The header uses `centerBreakpoint="lg"` and `size="big"` on `TopNavigation`.

At or above `lg`:

- The main navigation menu is rendered in the center region.
- The sign-in link is displayed.
- The mobile burger control is hidden.

Below `lg`:

- The desktop menu is removed from the visible bar and is expected to be represented by the host's mobile navigation sheet.
- The sign-in link is hidden from the bar.
- The mobile burger control can be displayed when `mobile` is supplied.
- Mingo AI, host actions, the primary CTA, and trailing side actions remain available through the shared layout.

The component does not mount or implement the mobile sheet itself. The host controls `mobile.isOpen`, `mobile.onToggle`, and optionally supplies the sheet's control identifier.

```mermaid
flowchart TD
    Viewport["Viewport Width"] --> Breakpoint{{"At least lg?"}}
    Breakpoint -->|"Yes"| Desktop["Desktop Menu and Sign In"]
    Breakpoint -->|"No"| Mobile["Burger Toggle and Host Mobile Sheet"]
    Desktop --> Shared["Mingo, Host Actions, CTA, and Side Actions"]
    Mobile --> Shared
```

## Header Composition

The `TopNavigation` shell receives the following regions:

1. **Leading region** — host-provided leading cells followed by the optional mobile toggle.
2. **Logo region** — the logo as plain content or rendered through `renderLink` when `logoHref` exists.
3. **Center region** — the `Main` navigation landmark containing top-level menus when menus exist.
4. **CTA region** — Mingo AI, sign-in, host actions, and the resolved primary CTA.
5. **Side actions region** — trailing host-provided cells such as ticket alerts.

The component uses a per-cell divider model: leading and trailing slots own their dividers rather than the header adding a global divider around arbitrary children.

### Right-Side Ordering

When at least one right-side item exists, the header renders items in this order:

1. Mingo AI launcher, if configured.
2. Sign-in link, if present.
3. Host-provided `actions`.
4. Resolved primary CTA.

The sign-in wrapper includes `data-site-signin`, which allows a host served from a shared or CDN page to hide the control before paint when a visitor already has a session.

### Primary CTA Resolution

The primary CTA is resolved from `nav.primaryCta`:

- An object produces an accent `Button` using its `href` and `label`.
- `'none'` produces no CTA.
- Other supported values use the host-provided `cta` node, or no CTA when that node is omitted.

The CTA is the only header element whose styling is explicitly selected as the accent button by `SiteHeader`; other navigation controls use transparent button styling.

## Auto-Hide Behavior

Auto-hide is opt-in through `autoHide`.

When enabled, the component installs a passive window scroll listener. The listener stores the previous scroll position in a ref rather than state, avoiding a header-wide render on every scroll event.

The visibility rules are:

- Scrolling downward past 50 pixels hides the header.
- Scrolling upward shows the header.
- Returning to 10 pixels or less shows the header.
- Opening a menu forces the header to remain shown, even while the scroll position would otherwise hide it.

The header is translated vertically with a 300 ms transform transition. Disabling `autoHide` does not require a reset effect because `headerShown` directly masks the stored `show` value.

```mermaid
stateDiagram-v2
    [*] --> Shown
    Shown --> Hidden: Scroll down past 50px
    Hidden --> Shown: Scroll up
    Hidden --> Shown: Scroll position at or below 10px
    Hidden --> Shown: A menu opens
    Shown --> Shown: Auto-hide disabled
```

## Accessibility

The component includes several accessibility safeguards:

- The top navigation menu is exposed as a `Main` navigation landmark through `aria-label="Main"`.
- Direct links and panel triggers expose `aria-current="page"` when their menu is active.
- The mobile toggle exposes an accessible label that changes between “Open menu” and “Close menu”.
- The mobile toggle exposes `aria-expanded` from `mobile.isOpen`.
- `aria-controls` is supplied only while the mobile sheet is open, preventing a reference to an unmounted element.
- The logo link receives the brand name as its accessible label.
- The skip link is the first tab stop and becomes visible only when focused.
- Shared `NAV_FOCUS_CLASS` styling is applied to links and interactive navigation controls.
- Menu icons and the chevron are decorative or supplementary; the chevron is explicitly marked `aria-hidden`.

The host should ensure that `skipToContentId` matches the `id` of the page's primary content region. If the mobile sheet uses a custom identifier, pass the same value through `mobile.controlsId`.

## Public Props

| Prop | Type or shape | Description |
|---|---|---|
| `nav` | `SiteNav` | Brand, top-level menus, sign-in link, and primary CTA configuration. |
| `pathname` | `string` | Host router pathname used for active-section resolution and menu lifecycle behavior. |
| `logo` | `React.ReactNode` | Required logo content. |
| `logoHref` | `string` | Optional destination that turns the logo into a link. |
| `renderLink` | `SiteNavLinkRenderer` | Host link renderer; defaults to the shared anchor renderer. Use this for framework routing. |
| `leading` | `React.ReactNode` | Leading cells such as an application sidebar toggle. |
| `actions` | `React.ReactNode` | Host actions rendered in the right cluster at every width. |
| `cta` | `React.ReactNode` | Host CTA used when the navigation model requests a trial or waitlist CTA. |
| `sideActions` | `React.ReactNode` | Trailing cells such as ticket alerts. |
| `mingo` | Object | Optional assistant launcher configuration: `source`, `icon`, `label`, and `shortcutHint`. |
| `mobile` | Object | Optional mobile control state: `isOpen`, `onToggle`, and `controlsId`. |
| `badges` | `Record<string, number>` | Badge values resolved by `NavPanel` for menu items. |
| `social` | `React.ReactNode` | Social content rendered under menus that request social content. |
| `autoHide` | `boolean` | Enables scroll-driven header hiding; defaults to `false`. |
| `backgroundClassName` | `string` | Opaque or host-selected ODS background class passed to `TopNavigation`. |
| `className` | `string` | Additional class names for the top-navigation shell. |
| `style` | `React.CSSProperties` | Inline styles passed to the top-navigation shell. |
| `skipToContentId` | `string` | Target for the skip link; defaults to `main-content`. |

## Dependency Responsibilities

The module's immediate dependencies have distinct responsibilities:

| Dependency | Responsibility in Navigation Site Header |
|---|---|
| `useActiveSection` | Derives the active top-level menu from navigation data and the current pathname. |
| `useNavMenus` | Provides open-menu state, trigger props, panel props, and close behavior. |
| `SiteNav` and `NavMenu` | Define the navigation data contract and menu content shape. |
| `TopNavigation` | Supplies the unified ODS header shell and its layout regions. |
| `NavPanel` | Renders dropdown or mega-menu contents, badges, social content, and navigation callbacks. |
| `HeaderButton` | Renders the mobile menu toggle as a header cell. |
| `MingoAiButton` | Renders and launches the optional Mingo AI entry point. |
| `Button` | Supplies shared button semantics and transparent or accent variants. |
| `EntityIcon` | Renders optional menu glyphs from `NavMenu.iconName`. |
| `renderLink` | Adapts links to the host router or defaults to a normal anchor renderer. |

The library artifact is consumed by OpenFrame OSS Frontend at the pinned package URL recorded in the repository ecosystem metadata: `@flamingo-stack/openframe-frontend-core@0.0.977`.

## Rendering and Interaction Flow

```mermaid
flowchart TD
    Start["Render SiteHeader"] --> Resolve["Resolve Active Menu and Open Menu State"]
    Resolve --> ScrollSetup["Install Scroll Listener When Auto-hide Is Enabled"]
    ScrollSetup --> BuildCta["Resolve Primary CTA"]
    BuildCta --> BuildMenu["Render Each Navigation Menu"]
    BuildMenu --> LinkChoice{{"Panel Content Present?"}}
    LinkChoice -->|"No"| LinkRender["Render Direct Link When href Exists"]
    LinkChoice -->|"Yes"| TriggerRender["Render Trigger and NavPanel"]
    LinkRender --> Shell["Compose TopNavigation"]
    TriggerRender --> Shell
    Shell --> Accessibility["Add Skip Link and ARIA State"]
    Accessibility --> Ready["Header Ready"]
```

## Integration Guidance

### Use the Host Router

Pass the host router's current pathname to `pathname` and provide a `renderLink` implementation when links must use framework navigation. The default renderer is suitable for ordinary anchors, but framework applications should use their unified or router-aware link component.

### Keep the Mobile Sheet Identifiers Aligned

When the host mounts a mobile sheet, its DOM identifier should match `mobile.controlsId`, or the shared `MOBILE_NAV_SHEET_ID` should be used consistently. Because `aria-controls` is intentionally omitted while the sheet is closed, the sheet should be present before the toggle exposes the reference.

### Provide a Content Target

Ensure the page contains a primary content element whose identifier matches `skipToContentId`. The default contract is `main-content`.

### Use Opaque Backgrounds by Default

The implementation is designed for an opaque header background. `backgroundClassName` should provide the host's background surface. A translucent glass treatment requires both a translucent background and an intentional blur implementation; the header itself does not add `backdrop-blur`.

### Treat Slots as Owned Regions

Leading and trailing slot content should own its divider and interaction semantics. Avoid adding a second divider in the slot when the host control already supplies one.

## Testing Considerations

Tests and manual verification should cover:

- Direct-link menus with and without `href`.
- Dropdown menus and mega menus opening, closing, and navigating.
- Active-section styling when `pathname` changes.
- Directional mega-menu motion when moving between mega-menu triggers.
- Mobile toggle labels, expanded state, and conditional controls reference.
- Desktop and mobile breakpoint behavior around `lg`.
- Mingo AI ordering before sign-in and other right-side actions.
- Object, `'none'`, and host-node primary CTA resolution.
- Auto-hide thresholds, upward reveal, and menu-open pinning.
- Skip-link focus visibility and target alignment.
- Custom router link rendering through `renderLink`.
- Header rendering with omitted optional slots.

## Operational Notes

- `SiteHeader` is a client component and must be rendered in an environment that supports client-side hooks and browser event listeners.
- Scroll handling is installed only when `autoHide` is enabled and is removed during cleanup or when the option changes.
- The header is sticky, occupies the top stacking layer with a z-index of 50, and exposes `data-site-header` as a page-scoped CSS hook.
- Navigation content and brand identity are supplied by the caller; this module does not hard-code platform-specific menu entries.
- The component is shared through `@flamingo-stack/openframe-frontend-core`, so changes to its source affect every application that consumes the corresponding artifact version.
