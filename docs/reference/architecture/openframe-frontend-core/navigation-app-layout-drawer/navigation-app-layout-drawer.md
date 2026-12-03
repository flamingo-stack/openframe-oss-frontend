# Navigation App Layout Drawer

The Navigation App Layout Drawer module provides an in-layout drawer for the OpenFrame frontend. It builds on Radix Dialog primitives but mounts the drawer inside the `AppLayout` main-content container instead of at the document viewport level. This keeps the application header and navigation sidebar visible and interactive while the drawer is open.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and consumed by this repository's web application. Its primary public type is `AppLayoutDrawerContentProps`; the module also exports the drawer root, trigger, close control, content, and standard header, title, description, body, and footer aliases.

[View the source implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/app-layout-drawer.tsx)

## Purpose And Scope

The Navigation App Layout Drawer addresses a layout-specific interaction pattern:

- Render a panel within the application work area rather than over the whole viewport.
- Leave the application header and sidebar usable while the panel is open.
- Provide a dimmed main-area backdrop that catches pointer input.
- Coordinate opening and closing with other in-layout panels and the mobile burger menu.
- Support left, right, top, and bottom placement.
- Support optional resizing, persisted panel sizes, responsive mobile behavior, and preserved subtree state.
- Reuse the standard Drawer content primitives so visual styling remains consistent.

It is not a separate data or navigation store. It owns dialog visibility, portal placement, sizing behavior, overlay interaction, and coordination signals; the content rendered inside the panel remains the consumer's responsibility.

## Architecture Overview

The module is a client-side React component family. `AppLayoutDrawer` wraps Radix's dialog root, while `AppLayoutDrawerContent` supplies the in-layout portal, overlay, animated panel, and optional resize handle.

```mermaid
flowchart TD
    Root["AppLayoutDrawer root"] --> Dialog["Radix Dialog root"]
    Dialog --> Trigger["AppLayoutDrawerTrigger"]
    Dialog --> Close["AppLayoutDrawerClose"]
    Dialog --> Content["AppLayoutDrawerContent"]
    Content --> Portal["Portal into AppLayout container"]
    Portal --> Overlay["Main-area backdrop"]
    Portal --> Panel["Animated drawer panel"]
    Panel --> Resize["Optional resize handle"]
    Panel --> Slots["Header, title, body, footer aliases"]
    Root --> Coordination["AppLayout drawer coordination"]
    Content --> Context["AppLayout container context"]
    Resize --> SizeHook["Resizable panel size hook"]
```

### Runtime Boundaries

The component has three important boundaries:

1. **Dialog boundary** — Radix manages trigger, close, focus, open-change events, and dialog content semantics.
2. **Layout boundary** — the portal targets the container returned by `useAppLayoutDrawerContainer`, normally the `AppLayout` main-area container.
3. **Panel boundary** — the panel owns sizing, responsive presentation, animation classes, and the manually rendered overlay.

## Exported Component Family

| Export | Role |
| --- | --- |
| `AppLayoutDrawer` | Root component. Controls open state and coordinates this drawer with other layout panels. |
| `AppLayoutDrawerTrigger` | Radix dialog trigger alias. |
| `AppLayoutDrawerClose` | Radix dialog close alias. |
| `AppLayoutDrawerContent` | Portal, overlay, animated panel, responsive behavior, and resize implementation. |
| `AppLayoutDrawerHeader` | Alias of the standard `DrawerHeader`. |
| `AppLayoutDrawerTitle` | Alias of the standard `DrawerTitle`. |
| `AppLayoutDrawerDescription` | Alias of the standard `DrawerDescription`. |
| `AppLayoutDrawerBody` | Alias of the standard `DrawerBody`. |
| `AppLayoutDrawerFooter` | Alias of the standard `DrawerFooter`. |
| `AppLayoutDrawerContentProps` | Public TypeScript props for drawer content. |

The header, title, description, body, and footer exports are aliases rather than new implementations. This keeps application code namespaced under the Navigation App Layout Drawer API while preserving the base Drawer styling contract.

## Open State And Coordination

The root supports both controlled and uncontrolled usage:

- `open` makes the drawer controlled.
- `defaultOpen` seeds uncontrolled state.
- `onOpenChange` observes and can react to transitions.
- `modal` defaults to `false`, allowing header and sidebar interaction while the drawer is open.

The root mirrors the effective open state in `DrawerOpenContext`. This local context is needed because Radix does not expose its internal open state through a public context, while the manually rendered overlay must still receive `data-state="open"` or `data-state="closed"` for animation and pointer-event classes.

Each root creates one stable `AppLayoutDrawerHandle` whose `close` method reads the latest state and callback through refs. The stable identity matters because the coordination service registers the same handle and passes it as `self` when notifying that this drawer opened. The coordinator can therefore close other registered panels without closing the drawer that just opened.

```mermaid
sequenceDiagram
    participant User as User
    participant Trigger as Drawer trigger
    participant Root as Drawer root
    participant Coordinator as Layout coordinator
    participant Other as Other layout panel
    participant Content as Drawer content
    User->>Trigger: Activate trigger
    Trigger->>Root: Request open
    Root->>Root: Update controlled or internal state
    Root->>Coordinator: Notify drawer did open
    Coordinator->>Other: Invoke close handle
    Root->>Content: Render open state
    Content->>Content: Animate overlay and panel in
    User->>Other: Open another panel
    Other->>Coordinator: Notify its own opening
    Coordinator->>Root: Invoke this drawer close handle
    Root->>Content: Render closed state
```

The coordination context also exposes the portal container. If the drawer is opened over the mobile burger menu, the drawer's z-index is intentionally above the mobile menu layers so the in-layout panel remains visible.

## Portal And Overlay Behavior

By default, `AppLayoutDrawerContent` uses the container from `useAppLayoutDrawerContainer`. Consumers can override this with `container`:

- Omit `container` to use the `AppLayout` main-area container.
- Pass an `HTMLElement` to target a custom portal container.
- Pass `null` to opt out of portaling according to Radix's portal behavior.

The drawer uses an absolutely positioned portal because it must be clipped to the layout container. This differs from a viewport-level Drawer, which normally uses fixed positioning and a portal attached to the document body.

Radix does not render its built-in overlay in non-modal mode. The module therefore renders a sibling `<div>` backdrop manually. The backdrop has two jobs:

1. Apply the normal dimmed overlay appearance.
2. Catch pointer events over the main content so clicks do not pass through to an underlying button and accidentally cause a close-then-reopen flicker.

Clicks on the header and sidebar are outside the portal container. They are explicitly prevented from dismissing the drawer, even when `dismissOnInteractOutside` is enabled. Clicks inside the main-area container can dismiss the drawer unless a consumer callback calls `preventDefault` or dismissal is disabled.

## Content Props

`AppLayoutDrawerContentProps` extends Radix Dialog content props, omitting the native `style` definition so the module can provide CSS property objects for both wrapper and panel styling. It also includes the following layout-specific options.

| Prop | Default | Description |
| --- | --- | --- |
| `side` | `right` | Placement on `right`, `left`, `top`, or `bottom`. |
| `flush` | `false` | Removes the default card gap and chrome. On desktop, a flushed panel still receives responsive border and radius styling. |
| `resizable` | `false` | Enables a keyboard- and pointer-accessible resize handle. |
| `minSize` | `320` | Lower size bound in pixels. |
| `maxSize` | Unlimited | Upper size bound, additionally constrained by available container space. |
| `defaultSize` | `560` horizontal, `480` vertical | Initial width or height before a stored choice is applied. |
| `storageKey` | None | Enables local persistence of the selected size when resizing is active. |
| `mobileBreakpoint` | `800` | Pixel threshold below which resizing and inline size are disabled. |
| `overlayClassName` | None | Additional classes for the manually rendered overlay. |
| `resizeAriaLabel` | Direction-based label | Accessible label for the resize separator. |
| `style` | None | Styles the animated dialog content wrapper. |
| `panelStyle` | None | Styles the inner panel, including the calculated size. |
| `className` | None | Additional classes for the inner panel. |
| `panelClassName` | None | Additional classes for the inner panel after the standard panel classes. |
| `container` | Context container | Overrides the portal destination. |
| `keepMounted` | `false` | Keeps the panel subtree mounted after its first open. |
| `dismissOnInteractOutside` | `true` | Allows main-area overlay interaction to close the drawer. Layout chrome never dismisses it. |
| `debugLayoutShift` | `false` | Logs ancestor horizontal-scroll metrics around opening and closing for layout-shift diagnosis. |

The standard Radix props remain available, including `aria-label`, `onInteractOutside`, and content event handlers. A consumer-provided `onInteractOutside` runs first and can prevent the module's default dismissal decision.

## Placement, Chrome, And Responsive Layout

The wrapper is absolutely positioned and animated from the selected edge. Horizontal drawers receive a width; vertical drawers receive a height. When `flush` is false, the wrapper receives an outside system spacing gap on the active edge and the panel receives card spacing, border, radius, and padding.

On mobile, the component switches at `mobileBreakpoint` using `matchMedia`. The JavaScript breakpoint defaults to the same 800-pixel threshold used by the library's `md:` classes, keeping behavior aligned:

- Inline width or height is not applied.
- The wrapper becomes inset on every side with no outer padding.
- Horizontal panels expand to full width; vertical panels expand to full height.
- Card radius and border are removed for edge-to-edge presentation.
- Inner content spacing remains available so content does not touch the viewport edges.

```mermaid
flowchart LR
    Open["Drawer opens"] --> Direction{"Horizontal side?"}
    Direction -->|"Yes"| Width["Calculate available width"]
    Direction -->|"No"| Height["Calculate available height"]
    Width --> Breakpoint{"Below mobile breakpoint?"}
    Height --> Breakpoint
    Breakpoint -->|"Yes"| FullArea["Full-area mobile panel"]
    Breakpoint -->|"No"| Sized["Apply inline width or height"]
    Sized --> Clamp["Clamp to minimum, maximum, and container room"]
    FullArea --> Render["Render panel and overlay"]
    Clamp --> Render
```

## Resizing And Size Persistence

When `resizable` is enabled, the component measures the portal container with `ResizeObserver`. It reserves 40 pixels for the wrapper spacing and resize grip, then asks `useResizablePanelSize` to clamp the panel size against:

- `minSize`;
- `maxSize`;
- available container extent minus the 40-pixel reserve.

If no `maxSize` is supplied, the natural upper limit is the available container space. The calculated width or height is merged into `panelStyle` after the component's own size style, so a caller's explicit `panelStyle.width` or `panelStyle.height` can override the calculated value.

The `PanelResizeHandle` is a sibling of the panel inside dialog content. This prevents the panel's `overflow-hidden` rule from clipping the grip. It exposes a separator role with orientation and numeric minimum, maximum, and current values.

Resize input supports:

- Pointer dragging with pointer capture.
- Arrow-key changes using 16-pixel steps.
- Shift plus an arrow key using 40-pixel steps.
- `Home` to reach the minimum.
- `End` to reach the maximum.
- Double-click reset through the underlying resize-handle API when supplied by the integration.

Pointer movement updates the DOM directly and commits React state on release. This avoids rerendering the entire drawer for every pointer event while still allowing descendants that observe layout changes to respond continuously.

If `storageKey` is provided, the size hook stores the rounded, clamped choice under a derived local-storage key. Changing the storage key causes the hook to reload the corresponding value rather than displaying the previous drawer's size.

## Preserving Panel State With `keepMounted`

By default, Radix unmounts dialog content after close. This is appropriate for transient drawers but can discard form state, component state, and fetched content. Setting `keepMounted` changes that behavior:

1. Before the first open, content renders nothing.
2. On the first open, the content mounts lazily.
3. Subsequent closes use Radix `forceMount`, keeping the subtree mounted.
4. The panel slides off-screen and the overlay fades out instead of unmounting.
5. Closed content is marked `inert` and `aria-hidden` so it cannot receive input or be reached by assistive technology.

The closed animation uses a fill-mode class to hold the final transparent and off-screen frame. Without this, the animation library can restore the resting frame after the exit animation and make a supposedly closed drawer visible again.

The resize handle is omitted while a persisted drawer is closed. This prevents an off-screen or partially visible grip from remaining interactive.

## Interaction And Dismissal Flow

```mermaid
flowchart TD
    Interaction["Interaction outside content"] --> Callback["Run consumer onInteractOutside"]
    Callback --> Prevented{"Consumer prevented default?"}
    Prevented -->|"Yes"| Keep["Keep drawer open"]
    Prevented -->|"No"| InContainer{"Target inside portal container?"}
    InContainer -->|"No, header or sidebar"| Chrome["Prevent dismissal"]
    InContainer -->|"Yes, main area"| Enabled{"dismissOnInteractOutside enabled?"}
    Enabled -->|"Yes"| Close["Close drawer"]
    Enabled -->|"No"| Persistent["Keep drawer open"]
```

The manually rendered overlay uses `pointer-events-auto` while open and `pointer-events-none` while closed. The dialog content also disables pointer events in its closed state. Together, these rules prevent hidden persisted content from intercepting input.

## Accessibility Contract

The module preserves Radix Dialog semantics and adds resize semantics:

- Use `AppLayoutDrawerTitle` for a visible accessible title whenever possible.
- If the content receives `aria-label` but no visible title, the implementation adds a screen-reader-only Radix title with that label.
- If no `AppLayoutDrawerDescription` is rendered, the component clears the default `aria-describedby`; an explicitly supplied `aria-describedby` remains authoritative.
- The resize handle is a focusable separator with orientation and size values.
- Persisted closed content is inert and hidden from assistive technology.
- Escape and the Radix close control remain available for persistent drawers.
- Header and sidebar controls remain interactive because the root is non-modal by default.

Consumers should provide meaningful `resizeAriaLabel` text when the panel's purpose is more specific than the default width or height label.

## Diagnostic Layout-Shift Mode

`debugLayoutShift` is an opt-in diagnostic aid. While the drawer is open, the component walks from the portal container through its ancestors and logs each element's:

- tag and identifier;
- abbreviated class name;
- horizontal overflow mode;
- `scrollLeft`;
- `scrollWidth`;
- `clientWidth`;
- whether horizontal overflow is present.

Snapshots are taken at mount, on the next animation frame, around 150 milliseconds, around 350 milliseconds, and during cleanup on close. The output is intended to identify an ancestor that gains horizontal scroll or exposes content with `overflow-x: visible`. This prop should be removed or disabled after diagnosis because it writes verbose console tables.

## Typical Composition

The following example shows the intended namespace and slot structure. It is illustrative and does not prescribe the consumer's trigger or content state.

```tsx
<AppLayoutDrawer>
  <AppLayoutDrawerTrigger>Open panel</AppLayoutDrawerTrigger>
  <AppLayoutDrawerContent
    side="right"
    resizable
    storageKey="customer-details"
    keepMounted
    aria-label="Customer details"
  >
    <AppLayoutDrawerHeader>
      <AppLayoutDrawerTitle>Customer details</AppLayoutDrawerTitle>
      <AppLayoutDrawerDescription>
        Review information without leaving the current work area.
      </AppLayoutDrawerDescription>
    </AppLayoutDrawerHeader>
    <AppLayoutDrawerBody>{/* Consumer-owned content */}</AppLayoutDrawerBody>
    <AppLayoutDrawerFooter>
      <AppLayoutDrawerClose>Close</AppLayoutDrawerClose>
    </AppLayoutDrawerFooter>
  </AppLayoutDrawerContent>
</AppLayoutDrawer>
```

For controlled usage, pass `open` and `onOpenChange` to `AppLayoutDrawer`. For a drawer that should not close from the main-area overlay, set `dismissOnInteractOutside={false}` and provide an explicit close control or rely on Escape.

## Operational Considerations

- The default portal destination must be present in the `AppLayout` context for normal in-layout behavior.
- A custom `container` changes which content is considered inside for dismissal checks.
- The 40-pixel resize reserve is intentional; it keeps the grip usable at maximum extent.
- Mobile rendering deliberately ignores inline resize dimensions, so desktop size choices do not force a constrained mobile panel.
- `keepMounted` is useful for expensive or stateful content, but it retains the subtree in memory after closing.
- `debugLayoutShift` should be used only during investigation.
- The drawer depends on the shared app-layout context, base Drawer primitives, panel resize handle, class utility, and resizable panel-size hook supplied by `@flamingo-stack/openframe-frontend-core`.

## Summary

Navigation App Layout Drawer is the layout-aware dialog surface for OpenFrame. Its distinctive behavior comes from combining a non-modal Radix dialog with an AppLayout-scoped portal, a manually managed backdrop, stable panel coordination, responsive edge-to-edge mobile rendering, and optional persistent resizing. The result is a drawer that behaves like a standard Drawer visually while remaining integrated with the application's navigation and work-area layout.
