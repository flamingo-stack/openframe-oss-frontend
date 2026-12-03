# Navigation Mobile Nav Sheet

The Navigation Mobile Nav Sheet is the small-viewport navigation surface used by OpenFrame applications. It renders a full-screen, modal navigation sheet from a shared `SiteNav` model, presents menu groups as accordions, and keeps actions such as sign-in and the primary call to action visible at the bottom while the navigation body scrolls.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this repository. Its source is [mobile-nav-sheet.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/mobile-nav-sheet.tsx).

## Purpose and Scope

The Navigation Mobile Nav Sheet adapts site navigation for viewports below the desktop navigation breakpoint. It is responsible for:

- Mounting only while the sheet is open.
- Rendering the supplied logo and a close control.
- Selecting mobile-specific menus when `nav.mobileMenus` is present, otherwise using `nav.menus`.
- Opening the menu group that contains the current pathname.
- Rendering linked menus as direct navigation rows and menus with links as expandable groups.
- Providing an optional Mingo AI launcher at the top of the navigation list.
- Pinning host actions, the primary CTA, and sign-in controls below the scrollable link area.
- Locking page scroll and trapping focus while the modal is open.

It does not fetch navigation data, decide authorization, or define application routes. The host supplies the navigation model, pathname, visual nodes, and link renderer.

## Architecture Overview

The component is a thin orchestration layer around shared navigation types, accessibility hooks, link rendering, and reusable navigation rows.

```mermaid
flowchart TD
    Host["Host Application"] --> Sheet["MobileNavSheet"]
    Host --> Model["SiteNav Model"]
    Host --> Path["Current Pathname"]
    Sheet --> Body["MobileNavSheetBody"]
    Body --> Active["resolveActiveSection"]
    Body --> Focus["useFocusTrap"]
    Body --> Scroll["usePreventScroll"]
    Body --> Groups["Menu Groups"]
    Body --> Rows["NavItemRow"]
    Body --> Links["Site Navigation Link Renderer"]
    Body --> Ai["Mingo AI Button"]
    Body --> Footer["Pinned Footer Actions"]
```

The component belongs to the navigation family in the shared frontend core library. It is consumed at runtime by this repository's web application through the pinned package preview dependency `@flamingo-stack/openframe-frontend-core` version `0.0.977`.

## Component Model

### MobileNavSheet

`MobileNavSheet` is the public component. It checks `isOpen` before rendering the body:

- When `isOpen` is `false`, it returns `null`, so the sheet and its interactive contents are not mounted.
- When `isOpen` is `true`, it delegates to `MobileNavSheetBody`.

This closed-state unmounting keeps the mobile overlay out of the document when it is not active. The desktop header panels remain the crawlable navigation surface, as described by the implementation comments.

### MobileNavSheetBody

`MobileNavSheetBody` owns the open-group state and composes the visible sheet. Its layout has three regions:

1. A fixed-height header containing the logo and close button.
2. A flexible, vertically scrollable navigation body.
3. An optional pinned footer containing host actions, the CTA, and sign-in.

The sheet uses a full small-viewport height of `100svh`, is fixed to the viewport, and has a high stacking order. The small-viewport unit avoids leaving the pinned footer inaccessible beneath mobile browser chrome.

### Navigation Rows

Menus are flattened for row rendering by combining all links from `menu.columns` with `menu.sideLinks`. Each link is passed to `NavItemRow` with the `sheet` variant. This gives mobile rows a consistent icon, label, optional description, optional “Built on” line, and optional unread counter.

A menu without links is treated as a direct link when `menu.href` exists. A menu without links and without an `href` is omitted. A menu with one or more links is rendered as an accordion group.

## Public API

The public props are defined by `MobileNavSheetProps`.

| Prop | Type | Purpose |
| --- | --- | --- |
| `nav` | `SiteNav` | Supplies menus, sign-in, primary CTA, and brand navigation data. |
| `isOpen` | `boolean` | Controls whether the sheet is mounted. |
| `onClose` | `() => void` | Closes the sheet after close, navigation, or CTA actions. |
| `pathname` | `string` | Host router pathname used to seed the active menu group. |
| `logo` | `React.ReactNode` | Host-rendered logo shown in the sheet header. |
| `renderLink` | `SiteNavLinkRenderer` | Optional custom renderer for internal and external links. |
| `cta` | `React.ReactNode` | Host CTA used when the navigation model requests a trial or waitlist CTA. |
| `actions` | `React.ReactNode` | Host actions shown above the pinned CTA. |
| `askAI` | object | Optional Mingo AI row configuration: `source`, `icon`, and `label`. |
| `extraMenus` | `NavMenu[]` | Additional groups appended after the site's configured menus. |
| `badges` | `Record<string, number>` | Runtime values keyed by `NavLink.badgeKey`. |
| `social` | `React.ReactNode` | Social content rendered under menus whose `showSocial` flag is enabled. |
| `backgroundClassName` | `string` | Optional ODS background class; defaults to `bg-ods-bg`. |

### CTA Resolution

The primary CTA is resolved from `nav.primaryCta`:

- An object produces a shared accent `Button` using its `href` and `label`.
- `'none'` produces no primary CTA.
- Other configured CTA modes use the host-supplied `cta` node.

The footer is rendered only when at least one of `actions`, the resolved primary CTA, or `nav.signIn` is available.

## Menu Selection and Active State

The sheet chooses menus in this order:

1. `nav.mobileMenus`, when defined.
2. `nav.menus`, as the fallback shared navigation model.
3. `extraMenus`, appended after the selected site menus.

At mount time, `resolveActiveSection` compares the supplied `pathname` with each menu's matching prefixes. A menu's explicit `match` prefixes take precedence over its `href`; otherwise its `href` is used as the prefix. The longest matching prefix wins, so the most specific current section opens initially.

This state is seeded once when the body mounts. Users can then open or close groups independently. Toggling a group updates only that group's boolean entry in the `openGroups` record.

```mermaid
flowchart LR
    Pathname["Host Pathname"] --> Resolver["resolveActiveSection"]
    Menus["Mobile Menus or Site Menus"] --> Resolver
    Resolver --> ActiveGroup["Initially Open Group"]
    ActiveGroup --> Accordion["Accordion State"]
    User["User Click"] --> Accordion
    Accordion --> LinkList["Expanded Link List"]
```

## Rendering Flow

The normal open flow is:

1. The host sets `isOpen` to `true`.
2. `MobileNavSheet` mounts `MobileNavSheetBody`.
3. The body combines site and extra menus and computes the active group from `pathname`.
4. Scroll locking is enabled through `usePreventScroll`.
5. Focus trapping is enabled through `useFocusTrap`, including Escape-to-close and focus restoration behavior.
6. The header, optional AI row, menu groups, and pinned footer are rendered.
7. Navigation, CTA, sign-in, and close interactions call `onClose` where appropriate.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Sheet as MobileNavSheet
    participant Body as MobileNavSheetBody
    participant Hooks as Accessibility Hooks
    participant User as User
    Host->>Sheet: Set isOpen to true
    Sheet->>Body: Mount sheet body
    Body->>Body: Resolve active menu from pathname
    Body->>Hooks: Lock scroll and trap focus
    Body-->>User: Render header, menus, and footer
    User->>Body: Select group or navigation action
    Body->>Host: Call onClose after navigation
    User->>Body: Press Escape or close button
    Body->>Host: Call onClose
```

## Layout and Interaction Details

### Header

The header is a non-scrolling row with a bottom border. It contains:

- The host-provided logo in a minimum-width flex container.
- An icon-sized transparent close button.
- A visible accessible label of “Close menu”.

The close button uses the shared navigation focus class and an X mark icon. The icon is decorative because the button already exposes its accessible name.

### Scrollable Body

The body occupies the remaining height with `min-h-0` and `flex-1`, then enables vertical scrolling and overscroll containment. Horizontal overflow is hidden. Padding is applied around the navigation content so rows align with the header and footer content.

If `askAI` is provided, the body starts with `MingoAiButton` in its `field` variant. The row closes the sheet after activation. The assistant identity and event source are supplied by the host or the assistant runtime rather than invented by the sheet.

### Direct Links

A menu with no flattened links is rendered as a direct link only when it has an `href`. The row shows the menu label and a right-chevron icon. The supplied link renderer handles internal links normally and opens links marked `external` in a new tab with `noopener noreferrer`.

### Accordion Groups

A menu with links renders a button row with:

- `aria-expanded` reflecting the group's state.
- `aria-controls` pointing to the expanded list when open.
- A down-chevron that rotates when the group is open.
- A stable group identifier derived from the sheet identifier and menu identifier.

The expanded list renders every flattened link through `NavItemRow`. A badge is passed only when the link has a `badgeKey` and the corresponding value exists in `badges`. Social content is rendered after the links when both `menu.showSocial` and `social` are truthy.

### Pinned Footer

The footer does not participate in body scrolling. It is a shrinking flex column with a top border and bottom padding that accounts for `env(safe-area-inset-bottom)`. This keeps controls reachable above an iOS home indicator.

Footer order is:

1. `actions`.
2. The resolved primary CTA.
3. The sign-in link from `nav.signIn`.

The component applies full-width behavior to descendant links and buttons so the controls remain easy to activate on touch screens.

## Accessibility Behavior

The sheet is rendered as a modal dialog with:

- `role="dialog"`.
- `aria-modal="true"`.
- `aria-label="Navigation menu"`.
- A focusable root with `tabIndex={-1}`.

`useFocusTrap` handles initial focus, Tab containment, Escape-to-close, and guarded focus restoration. `usePreventScroll` provides shared, reference-counted scroll locking that is aware of other overlays such as modals and chat surfaces.

Interactive elements use semantic buttons and links. Accordion relationships are exposed with `aria-expanded` and `aria-controls`; decorative chevrons and the close icon are hidden from assistive technology.

## Dependencies and Ownership

The feature is assembled from the shared frontend core library rather than defining application-specific navigation primitives locally.

| Dependency | Responsibility | Ownership |
| --- | --- | --- |
| `SiteNav`, `NavMenu`, `NavLink` | Navigation configuration and link data | `openframe-oss-lib` |
| `resolveActiveSection` | Selects the menu matching the current pathname | `openframe-oss-lib` |
| `usePreventScroll` | Coordinates modal scroll locking | `@react-aria/overlays` |
| `useFocusTrap` | Focus containment, Escape handling, and focus restoration | `openframe-oss-lib` |
| `NavItemRow` | Consistent mobile link row rendering and badges | `openframe-oss-lib` |
| `defaultRenderSiteNavLink` | Internal and external link behavior | `openframe-oss-lib` |
| `MingoAiButton` | Optional assistant launcher row | `openframe-oss-lib` |
| `Button` and icon components | Controls, focus styling, and visual affordances | `openframe-oss-lib` |

```mermaid
flowchart TD
    Sheet["Navigation Mobile Nav Sheet"] --> Types["Navigation Types"]
    Sheet --> Active["Active Section Resolver"]
    Sheet --> Focus["Focus Trap"]
    Sheet --> Rows["Navigation Item Rows"]
    Sheet --> Renderer["Site Link Renderer"]
    Sheet --> Assistant["Mingo AI Button"]
    Sheet --> Controls["Shared Buttons and Icons"]
    Sheet --> Aria["React Aria Scroll Lock"]
```

## Integration Guidance

A host integrating the component should:

1. Pass the same `SiteNav` model used by the site's header, unless a deliberately different `mobileMenus` model is required.
2. Pass the router's current pathname so the relevant group opens on first mount.
3. Provide a stable `onClose` callback that updates the host's open state.
4. Provide a logo node appropriate for the mobile header.
5. Supply `renderLink` when the host router needs custom link behavior; otherwise the default renderer is used.
6. Pass badge counts by the exact keys referenced by `NavLink.badgeKey`.
7. Keep `actions`, `cta`, and `social` as host-owned nodes so their behavior remains application-specific.
8. Ensure the trigger that opens the sheet can associate its expanded state with the sheet identifier used by the host navigation integration.

The component does not expose an imperative API. Opening, closing, route changes, and host-specific actions are controlled through props and callbacks.

## State and Edge Cases

- **Closed sheet:** Returns `null`; no focus trap or scroll lock is mounted by this component.
- **No menus:** The body still renders its header and any available footer controls.
- **Empty menu without `href`:** The menu is skipped.
- **Empty menu with `href`:** The menu becomes a direct navigation row.
- **No matching pathname:** All accordion groups start closed.
- **Multiple matching prefixes:** The longest matching prefix determines the initial group.
- **No assistant label:** `MingoAiButton` may render nothing when neither its props nor the assistant runtime provides a name.
- **No footer content:** The pinned footer is omitted entirely.
- **External link:** The default renderer opens it in a new tab with safe opener settings.
- **Small mobile browser chrome:** `100svh` and safe-area padding preserve access to the footer.

## Testing Considerations

Tests and reviews of this component should cover:

- Closed-state unmounting and open-state mounting.
- Initial expansion for exact, nested, and overlapping menu prefixes.
- Fallback from `mobileMenus` to `menus` and ordering of `extraMenus`.
- Direct-link rendering versus accordion rendering.
- Correct `aria-expanded` and `aria-controls` values.
- Closing after link, CTA, sign-in, AI, close-button, and Escape interactions.
- Badge lookup through `badgeKey`.
- Social content placement only for menus with `showSocial`.
- Footer pinning while the navigation body scrolls.
- Safe-area bottom padding and small-viewport height behavior.
- Focus containment, initial focus, focus restoration, and shared scroll-lock behavior.

## Operational Summary

Navigation Mobile Nav Sheet is a presentation and interaction boundary between host application navigation state and the shared OpenFrame navigation system. The host owns the model and lifecycle; the component owns mobile layout, accordion state, accessibility behavior, and consistent link presentation. Its most important invariant is that the navigation body may scroll independently while the controls needed to leave or complete the navigation flow remain pinned and reachable.
