# Navigation Mobile Side Panel

The Navigation Mobile Side Panel is a reusable phone-only overlay supplied by the `@flamingo-stack/openframe-frontend-core` library and consumed by OpenFrame OSS Frontend applications. It presents arbitrary content in a side drawer below the mobile top bar, protects the rest of the page with a scrim, and supports keyboard, pointer, and touch dismissal.

The implementation is maintained in the [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/mobile-side-panel.tsx).

## Purpose And Scope

The Navigation Mobile Side Panel provides the presentation and interaction shell for mobile navigation or other temporary side content. It does not decide what appears in the panel, how navigation entries are constructed, or where application routes lead. Those responsibilities remain with the caller and its navigation configuration.

The component is designed to:

- Slide from either the left or right edge of the viewport.
- Begin below the 56-pixel phone top bar.
- Use a 320-pixel panel on windows at least 400 pixels wide and the full available width on smaller windows.
- Keep its React subtree mounted while closed so child state is preserved and the closing animation can complete.
- Prevent document scrolling and trap focus while the visible panel is active.
- Close from a scrim tap, Escape, or a sufficiently long horizontal swipe toward the panel's own edge.
- Follow the user's finger during a horizontal close gesture without taking over ordinary vertical scrolling.
- Provide a portal host inside the panel for child overlays such as menus and popovers.

It is a mobile surface rather than a desktop sidebar. The component is hidden at the `md` breakpoint and is intended to be mounted in the mobile sidebar row coordinated by the surrounding application layout.

## Component Inventory

| Component | Role |
| --- | --- |
| `MobileSidePanel` | Renders the overlay layer, scrim, sliding dialog, touch gesture handling, focus management, scroll locking, and portal context. |
| `MobileSidePanelProps` | Defines the caller-controlled open state, close callback, accessible label, slide direction, and panel content. |

The implementation also uses these library primitives:

- `usePreventScroll` from `@react-aria/overlays` to lock page scrolling while the panel is active.
- `useFocusTrap` from the library focus hooks to retain keyboard focus and handle Escape.
- `useMdUp` from the library media-query hooks to disable mobile behavior after the viewport reaches the desktop breakpoint.
- `cn` for conditional class composition.
- `OVERLAY_BACKDROP_CLASS` from the drawer UI primitives for the scrim appearance.
- `PortalContainerContext` to give panel children a local portal destination.

## Architecture Overview

The application owns the panel's content and state. The library component owns the mobile overlay mechanics. Navigation-specific components, such as the mobile burger menu or a navigation sheet, can supply their own content through `children` without duplicating overlay behavior.

```mermaid
flowchart TD
    AppLayout["Application Layout"] --> MobileSidePanel["MobileSidePanel"]
    MobileSidePanel --> Scrim["Overlay Scrim"]
    MobileSidePanel --> Dialog["Sliding Dialog"]
    MobileSidePanel --> Focus["Focus Trap"]
    MobileSidePanel --> Scroll["Document Scroll Lock"]
    MobileSidePanel --> Portal["Panel Portal Host"]
    Dialog --> Content["Caller-Provided Content"]
    Content --> Navigation["Mobile Navigation or Other Panel Content"]
```

### Layering Model

The outer layer is absolutely positioned over the application layout and starts at `top: 56px`, leaving the phone top bar exposed. It has a high stacking level and clips horizontal overflow so the hidden panel does not widen the page. The outer layer itself ignores pointer events; the scrim and panel explicitly opt back in when appropriate.

```mermaid
flowchart TD
    TopBar["Phone Top Bar"] --> OverlayLayer["Mobile Side Panel Layer"]
    OverlayLayer --> ScrimLayer["Scrim"]
    OverlayLayer --> PanelLayer["Sliding Panel"]
    PanelLayer --> PortalHost["Portal Host"]
    PortalHost --> ChildOverlay["Child Popovers and Menus"]
```

The scrim covers the available area beneath the top bar. When the panel is closed, the scrim is transparent and does not accept clicks. When the panel is open, it becomes opaque according to the shared backdrop style and closes the panel when clicked.

## Public API

### `MobileSidePanelProps`

| Property | Type | Required | Behavior |
| --- | --- | --- | --- |
| `open` | `boolean` | Yes | Controls the visible or off-screen state. The subtree remains mounted when this is `false`. |
| `onClose` | `() => void` | Yes | Called for scrim clicks, Escape, and qualifying edge-directed swipes. |
| `label` | `string` | Yes | Becomes the dialog's accessible name through `aria-label`, for example `Chats`. |
| `side` | `'left' \| 'right'` | No | Selects the slide edge. The default is `'left'`. |
| `children` | `ReactNode` | Yes | The content rendered inside the panel. |

A caller should treat `onClose` as the single dismissal path. The panel does not mutate `open` itself; the parent must update that value after receiving the callback.

## Rendering And Responsive Behavior

The component renders a client-side component because it uses state, refs, touch events, media queries, and browser overlay behavior. Its responsive behavior has three relevant states:

1. **Closed on mobile:** the panel remains mounted, is translated beyond its selected edge, is inert, and does not accept interaction.
2. **Open on mobile:** the panel is translated into view, the scrim accepts clicks, document scrolling is locked, and focus is trapped.
3. **Open while `md` or larger:** the CSS hides the entire mobile layer and the behavioral `active` flag is false, so the component does not retain scroll lock or focus capture after a viewport change.

The `active` flag is calculated as `open && mdUp !== true`. Treating an unresolved media-query value as active avoids prematurely enabling desktop behavior while the viewport state is not yet known. The `md:hidden` class remains the final visual boundary for the mobile-only surface.

## State And Interaction Flow

The panel uses a small set of local values:

- `panelRef` identifies the dialog for focus management.
- `portalHost` stores the DOM node supplied through `PortalContainerContext`.
- `drag` is render state used to apply the current touch translation.
- `dragRef` mirrors the latest drag distance synchronously so a quick flick can be evaluated even if React has not rendered the final move event.
- `touchRef` stores the initial touch coordinates and whether the gesture has been classified as horizontal.

```mermaid
flowchart TD
    Closed["Closed"] -->|"open becomes true"| Open["Open and Interactive"]
    Open -->|"Scrim click or Escape"| Closed
    Open -->|"Horizontal swipe reaches threshold"| Closed
    Open -->|"Viewport reaches md"| Hidden["Hidden and Inactive"]
    Hidden -->|"Viewport returns below md"| Closed
    Closed -->|"Viewport reaches md"| Hidden
```

The close callback is intentionally external. This keeps route changes, menu selection, and application state transitions in the parent rather than embedding navigation policy in a generic panel.

## Touch Gesture Processing

The panel distinguishes a horizontal dismissal gesture from normal content scrolling:

1. `onTouchStart` records the first touch point.
2. `onTouchMove` waits until movement exceeds the 8-pixel lock distance.
3. Once movement is large enough, the gesture is classified as a swipe only when horizontal travel is greater than vertical travel.
4. Vertical gestures are left to the panel content, allowing lists and navigation menus to scroll normally.
5. Horizontal movement is converted into positive travel toward the panel's own edge. Movement in the opposite direction is clamped to zero.
6. While dragging, the panel uses an immediate transform with no transition so it tracks the finger.
7. On release or cancellation, the drag is reset. If travel reached 64 pixels, `onClose` is called; otherwise the panel returns to its open position through the normal transition.

The exported `MOBILE_SIDE_PANEL_SWIPE_CLOSE_PX` constant is the 64-pixel close threshold. The internal `SWIPE_LOCK_PX` constant is 8 pixels.

```mermaid
flowchart TD
    TouchStart["Touch Starts"] --> Move["Touch Moves"]
    Move --> Lock["Movement Exceeds 8 Pixels"]
    Lock --> Direction{"Horizontal Movement?"}
    Direction -->|"No"| ScrollContent["Keep Content Scrollable"]
    Direction -->|"Yes"| Track["Track Edge-Directed Drag"]
    Track --> Threshold{"Travel Reaches 64 Pixels?"}
    Threshold -->|"No"| SpringBack["Animate Back to Open Position"]
    Threshold -->|"Yes"| Release["Call onClose"]
    ScrollContent --> End["Touch Ends"]
    SpringBack --> End
    Release --> End
```

Both `touchend` and `touchcancel` use the same completion path. A cancelled gesture therefore cannot leave stale drag state in the panel.

## Accessibility And Input Management

When active, the panel is exposed as a modal dialog with:

- `role="dialog"`.
- `aria-modal="true"`.
- `aria-label` populated from the required `label` prop.
- `tabIndex={-1}` so the dialog itself can be used as a focus target.
- A focus trap that calls `onClose` for Escape.

When `open` is false, the dialog receives `inert`, preventing interaction with its mounted descendants while it is off screen. The outer layer has `pointer-events-none` by default, and the open scrim and panel explicitly restore pointer interaction.

The implementation does not define a visible close button. Callers that need one should render it within `children` and connect it to the supplied close behavior through their own content. Scrim and Escape dismissal remain available independently of that content.

## Portal Behavior

A `div` at the end of the panel is registered as `portalHost`. The panel wraps its children in `PortalContainerContext.Provider`, passing that host as the context value. Descendant components that use the library's portal-container support can therefore place menus, popovers, and similar overlays inside the panel's stacking context instead of escaping to an unrelated document-level container.

This is important for mobile navigation because a child dropdown must remain visually associated with the panel and must not appear behind the panel, scrim, or top bar. The portal host is internal and is not exposed as a prop.

## Styling And Motion

The component combines shared library classes with conditional utility classes:

- The panel is a vertical flex container with a panel background and border.
- A left panel uses a right border at widths of at least 400 pixels; a right panel uses a left border.
- The open state uses `translate-x-0`.
- A closed left panel uses `-translate-x-full`; a closed right panel uses `translate-x-full`.
- The open and close animation lasts 300 milliseconds with an ease-out transform.
- During a drag, transition is disabled and an inline `translateX` follows the finger.
- `motion-reduce:transition-none` removes motion for users who request reduced motion.
- The scrim uses the shared `OVERLAY_BACKDROP_CLASS` and a 300-millisecond opacity transition.

The panel width rule is responsive: it is full width below 400 pixels and 320 pixels from 400 pixels upward. This avoids leaving an unusably narrow remainder on small phones while preserving a compact drawer on larger phones.

## Integration Guidance

Mount the component in the application layout location intended for the mobile start panel, beneath the phone top bar. The parent should:

1. Keep a single source of truth for `open`.
2. Pass a stable, descriptive `label` that identifies the panel content.
3. Render navigation or feature-specific content through `children`.
4. Update `open` to `false` from `onClose`.
5. Avoid adding a second document scroll lock or focus trap around the same panel unless the child interaction specifically requires it.
6. Ensure child popovers use the library portal-container mechanism when they must remain inside the panel layer.
7. Test both left and right placement if the application supports both directions.
8. Test viewport changes from phone to tablet width while the panel is open.

A minimal usage shape is:

```tsx
<MobileSidePanel open={isOpen} onClose={() => setIsOpen(false)} label="Navigation">
  <NavigationContent />
</MobileSidePanel>
```

The example shows the public contract only. The application supplies the actual navigation content and state implementation.

## Failure And Edge Cases

| Situation | Result |
| --- | --- |
| Scrim is clicked while open | `onClose` is called. The scrim is marked `aria-hidden` because it is not meaningful content. |
| Escape is pressed while active | The focus-trap hook invokes `onClose`. |
| User drags vertically | The panel does not claim the gesture, so its content can scroll. |
| User drags away from the panel edge | Travel is clamped to zero and the panel does not move in that direction. |
| Swipe ends below 64 pixels | Drag state clears and the panel animates back to its open position. |
| Swipe reaches at least 64 pixels | `onClose` is called after the gesture is completed. |
| Touch is cancelled | The same cleanup and threshold check as touch end runs. |
| Window widens to `md` or larger while open | The mobile layer is hidden and scroll locking and focus trapping are disabled. |
| Panel is closed | Content remains mounted but is inert, off screen, and non-interactive. |
| Child overlay needs a local stacking context | The child can use the provided portal-container context and mount into the panel's internal host. |

## Testing Considerations

Tests should verify behavior rather than implementation-specific class strings wherever possible. Important coverage includes:

- Accessible dialog role, modal state, and caller-provided label.
- Closed panels being inert and visually translated off screen.
- Scrim dismissal and Escape dismissal.
- Left-side default behavior and right-side placement.
- The 320-pixel and full-width responsive rules at the 400-pixel boundary.
- Vertical touch movement remaining available for scrolling.
- Horizontal movement tracking the finger and clamping reverse travel.
- The 64-pixel threshold distinguishing close from spring-back behavior.
- Cleanup after both touch end and touch cancellation.
- Scroll and focus behavior when `open` changes or the viewport crosses the `md` breakpoint.
- Preservation of child state while the panel is closed.
- Availability of the panel-specific portal host to descendants.

## Dependency And Ownership Summary

Navigation Mobile Side Panel is not implemented in the application repository itself. OpenFrame OSS Frontend consumes it from the pinned `@flamingo-stack/openframe-frontend-core` artifact, currently resolved in the repository ecosystem data to the package preview version `0.0.977`. The library owns the component implementation and its low-level navigation UI dependencies; the application owns composition, routes, content, and open-state decisions.

This separation allows the same mobile overlay contract to support the burger menu and other side-panel content while keeping responsive behavior, accessibility, gestures, and layering consistent across applications.
