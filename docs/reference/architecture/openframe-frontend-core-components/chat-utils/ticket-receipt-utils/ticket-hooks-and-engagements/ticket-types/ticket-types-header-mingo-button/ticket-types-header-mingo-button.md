# Ticket Types Header Mingo Button

## Overview

The Ticket Types Header Mingo Button module documents the navigation primitives that place Mingo AI in OpenFrame headers and mobile navigation surfaces. The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this repository. The pinned package source is [header-mingo-button.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/navigation/header-mingo-button.tsx).

The module has two related launcher contracts:

- `HeaderMingoButton` is a controlled header cell for an application header. Its host owns the drawer state and passes `isActive`.
- `MingoAiButton` is a stateless launcher for the site header, in-page actions, and mobile navigation. It opens the assistant through the runtime opener or an `ask-ai:open` custom event.

The surrounding navigation components provide the header shell, responsive mobile surfaces, sidebar integration, accessibility behavior, and visual conventions that keep the Mingo affordance consistent with the rest of the product.

## Module Boundaries

This is a library-backed frontend module rather than a standalone route or data service. It publishes no HTTP endpoint and owns no ticket data. The application consumes the library artifact through the pinned package version recorded in the repository ecosystem facts:

- npm package: `@flamingo-stack/openframe-frontend-core`
- pinned preview version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

The component files documented here are defined in the OpenFrame OSS Library. Runtime composition, assistant identity, routing, and drawer mounting remain host responsibilities.

## Architecture Overview

```mermaid
flowchart LR
    Host["OpenFrame host application"] --> Header["SiteHeader or application header"]
    Header --> TopNav["TopNavigation shell"]
    Header --> MingoLauncher["MingoAiButton"]
    Header --> HeaderCell["HeaderMingoButton"]
    MingoLauncher --> Runtime["Assistant runtime opener"]
    MingoLauncher --> Event["ask-ai:open event"]
    HeaderCell --> DrawerState["Host-controlled drawer state"]
    Runtime --> Chat["Mounted Mingo chat panel"]
    Event --> Chat
    Header --> MobileSheet["MobileNavSheet"]
    MobileSheet --> MobileLauncher["MingoAiButton variant field"]
    MobileLauncher --> Chat
    Header --> MobileMenu["MobileBurgerMenu"]
    MobileMenu --> SidebarSlot["Navigation sidebar slot"]
    SidebarSlot --> ChatHistory["Optional chat history or host action"]
```

## Core Components

### Header Mingo Button

`HeaderMingoButton` accepts all standard HTML button attributes and adds three state and presentation options:

| Prop | Default | Behavior |
|---|---:|---|
| `isActive` | `false` | Exposes drawer state through `aria-pressed`. |
| `iconOnly` | `false` | Uses a square top-navigation cell and hides the wordmark. |
| `closeWhenActive` | `false` | Shows the close icon while active even when the wordmark is visible. |
| `className` | — | Adds host-specific classes without replacing the component contract. |

The component renders the library `Button` with the `cell` variant and `type="button"`. Its resting icon is the Mingo `AgentMark`; when active and configured to close, it swaps to `XmarkIcon`. The accessible label is `Mingo AI` in the normal state and `Close Mingo AI` when the close affordance is visible.

The width contract is responsive:

- `iconOnly` uses `--top-nav-cell`, normally the square cell width published by `TopNavigation`.
- The labeled form uses a fixed `140px` cell from the medium breakpoint upward.
- The button has no separate active background. State is communicated semantically through `aria-pressed` and, where requested, through the icon swap.

### Mingo AI Button

`MingoAiButton` is the general-purpose assistant launcher. It supports three variants:

| Variant | Intended surface | Layout behavior |
|---|---|---|
| `inline` | Site header | The assistant name collapses below `lg`; the glyph remains available. |
| `button` | In-page cards and question rows | The name and optional shortcut hint remain visible. |
| `field` | Mobile navigation sheet | Full-width menu row with the assistant identity as its prompt. |

The host may provide `icon` and `label` from server-resolved assistant configuration. If omitted, the component reads the assistant runtime. If no label is available from either source, it renders nothing instead of inventing an assistant identity.

The launcher can optionally bind `Cmd+K` on Apple platforms or `Ctrl+K` elsewhere. It ignores modified combinations that should belong to editors or other controls, prevents the browser default only for the matching shortcut, and invokes the same opener used by a click.

### `openAskAi`

`openAskAi(source, options)` is the event-based fallback for hosts without a runtime opener. It trims an optional prompt and dispatches a typed `CustomEvent` using the shared `ASK_AI_OPEN_EVENT`. The event detail contains the source and may include a prompt and playbook request. Source normalization to an empty string allows a source-less launcher to match a panel whose runtime source is also empty.

## Launcher Selection Rules

Use the two Mingo launchers for different ownership models rather than merging them:

| Requirement | Use |
|---|---|
| A dashboard or application header owns an open/closed drawer state | `HeaderMingoButton` |
| A site header opens a mounted assistant panel | `MingoAiButton variant="inline"` |
| An FAQ or in-page question card starts assistant chat | `MingoAiButton variant="button"` |
| A mobile site sheet exposes the assistant as a navigation row | `MingoAiButton variant="field"` |

`HeaderMingoButton` is a controlled toggle. `MingoAiButton` is a launcher and does not keep drawer state locally. The source code explicitly treats these as distinct contracts and surfaces.

## Header Composition

`SiteHeader` places `MingoAiButton` first in the right-side cluster, before sign-in, host actions, the primary CTA, and trailing action cells. It passes through the configured assistant `source`, `icon`, `label`, and `shortcutHint`. `TopNavigation` supplies the surrounding height, cell width variable, background, and layout zones; the launcher supplies its own interaction and focus treatment.

The header is responsive:

- Desktop navigation menus occupy the center zone.
- The Mingo launcher stays in the right cluster at narrow widths.
- Site navigation menus and sign-in move into `MobileNavSheet` below the large breakpoint.
- The host can omit `mingo` entirely when no assistant launcher should be shown.

```mermaid
sequenceDiagram
    participant User
    participant Launcher as "MingoAiButton"
    participant Runtime as "Assistant runtime"
    participant EventBus as "ask-ai event bus"
    participant Panel as "Mounted chat panel"

    User->>Launcher: Click or matching keyboard shortcut
    alt Runtime opener exists
        Launcher->>Runtime: open with empty options
        Runtime->>Panel: Open assistant panel
    else Runtime opener absent
        Launcher->>EventBus: Dispatch ask-ai:open with source
        EventBus->>Panel: Source-filtered open request
    end
```

## Mobile Navigation Integration

### Mobile Navigation Sheet

`MobileNavSheet` is a full-screen, modal navigation surface below the site header. When its `askAI` prop is present, it renders `MingoAiButton` with `variant="field"`, forwarding the assistant source, icon, and label. The row closes the sheet after activation while the assistant opener handles chat presentation.

The sheet also:

- Locks page scrolling while open.
- Traps focus and closes on Escape.
- Lists plain links and grouped menu links from the same `SiteNav` data used by the desktop header.
- Places account entries and host actions after the navigation groups.
- Keeps primary CTA and sign-in actions in a sticky ending region when needed.

`MobileNavSections` converts menus into mobile groups, removes account links already represented by the account group, and preserves social content on the final group of a menu.

### Mobile Burger Menu and Side Panel

`MobileBurgerMenu` is the application/sidebar-oriented mobile drawer. It can render grouped or sectioned navigation, account information, logout, host-provided slots, and optional chat-history content. It keeps the grouped section slot mounted only while open or during the close animation, avoiding an always-mounted duplicate of chat history on mobile.

`MobileSidePanel` is a reusable phone panel for content such as chat history. It provides a scrim, focus trap, scroll lock, inert closed content, and swipe-to-close behavior. These components do not launch Mingo by themselves, but they are the presentation surfaces into which host-owned Mingo or chat slots can be placed.

## Application Sidebar Relationship

`NavigationSidebar` provides the desktop and tablet navigation framework used by application shells. It supports flat, grouped, and sectioned navigation, persisted collapse state, tablet overlays, drawer mode, optional resizing, loading placeholders, and top, section, and footer slots.

The Mingo-related integration point is the slot contract:

- `NavigationSidebarActionRow` supplies a navigation-shaped action row for host-owned actions such as starting a chat.
- `NavigationSidebarSlot` accepts either a node or a function receiving `{ minimized, inDrawer, toggle }`.
- `MobileBurgerMenu` reuses the same top, section, and footer slots in its drawer.
- `NavigationSidebarGroupedEntries` and `NavigationSidebarSectionedEntries` keep active, pending, folded, and disabled states consistent across desktop and mobile drawer presentations.

This means chat history or a Mingo action can be provided once by the host and adapted to both expanded and drawer states without changing the launcher implementation.

## State and Event Flow

```mermaid
flowchart TD
    Start["User activates Mingo control"] --> Kind{{"Which launcher contract?"}}
    Kind -->|"Controlled header cell"| Controlled["Host updates isActive"]
    Controlled --> Pressed["aria-pressed reflects drawer state"]
    Controlled --> CloseIcon["Optional close icon when active"]
    Kind -->|"Stateless assistant launcher"| Resolve["Resolve runtime opener and identity"]
    Resolve --> HasLabel{{"Assistant label available?"}}
    HasLabel -->|"No"| Nothing["Render no launcher"]
    HasLabel -->|"Yes"| OpenPath{{"Runtime opener available?"}}
    OpenPath -->|"Yes"| Direct["Invoke runtime opener"]
    OpenPath -->|"No"| Dispatch["Dispatch source-filtered event"]
    Direct --> Assistant["Mounted assistant panel"]
    Dispatch --> Assistant
```

## Accessibility Contract

The module follows the navigation library's accessibility conventions:

- `HeaderMingoButton` uses `aria-label` and `aria-pressed` for the controlled drawer state.
- `MingoAiButton` keeps the assistant label in the DOM even when it is visually collapsed in the desktop header. The label is visually hidden rather than removed, preserving the button's accessible name.
- The shortcut is exposed with `aria-keyshortcuts` only after the visitor platform is known and `shortcutHint` is enabled.
- All launchers use a real button with `type="button"`, preventing accidental form submission.
- Mobile sheets and drawers use modal dialog semantics, focus trapping, Escape handling, scroll locking, and `inert` closed content.
- Navigation links retain real href behavior where applicable, so modified clicks and new-tab behavior remain browser-native.
- Reduced-motion classes disable or remove animated transitions for supported navigation surfaces.

## Styling and Design-System Dependencies

The components use OpenFrame Design System tokens and shared primitives rather than local visual constants:

- `Button` supplies variants, focus rings, sizing, and disabled behavior.
- `AgentMark` supplies the Mingo identity glyph.
- `XmarkIcon` supplies the active close affordance.
- `cn` composes conditional class names.
- `MingoEdgeLight` supplies the animated outline treatment for `MingoAiButton` outside field mode.
- `TopNavigation` publishes `--top-nav-cell` and owns the header height.
- ODS text, border, background, accent, and secondary-color tokens provide theme-aware rendering.

The inline launcher uses a restrained hover surface and an optional edge-light shimmer. The field variant intentionally omits the edge effect so it behaves like the other mobile navigation rows.

## Host Integration Checklist

1. Select `HeaderMingoButton` when the host owns a controlled Mingo drawer toggle.
2. Select `MingoAiButton` when the component should request opening an assistant without owning panel state.
3. Pass the server-resolved assistant `label` and `icon` whenever the assistant can be renamed or branded.
4. Pass a stable `source` so multiple assistant panels can ignore events intended for another panel.
5. Mount the matching chat panel or assistant runtime; the launcher alone does not create chat UI.
6. Use `variant="field"` in `MobileNavSheet.askAI` rather than duplicating a mobile-specific button.
7. Keep `TopNavigation` above the launcher so the cell width and responsive height variables are available.
8. Preserve the focus and modal behavior supplied by `MobileNavSheet`, `MobileBurgerMenu`, or `MobileSidePanel`.
9. Do not merge `HeaderMingoButton` and `MingoAiButton`; their controlled and stateless contracts are intentionally different.

## Source Files

All implementation source links below are verified links supplied by the component headers and point to the OpenFrame OSS Library revision consumed by this repository.

- [Header Mingo Button](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/navigation/header-mingo-button.tsx)
- [Mingo AI Button](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/navigation/mingo-ai-button.tsx)
- [Site Header](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/navigation/site-header.tsx)
- [Mobile Navigation Sheet](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/navigation/mobile-nav-sheet.tsx)
- [Mobile Burger Menu](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/navigation/mobile-burger-menu.tsx)
- [Mobile Side Panel](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/navigation/mobile-side-panel.tsx)
- [Navigation Sidebar](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/navigation/navigation-sidebar.tsx)
- [Top Navigation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/navigation/top-navigation.tsx)
