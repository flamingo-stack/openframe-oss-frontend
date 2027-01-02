# Ticket Types Interactive Wrapper

## Overview

The Ticket Types Interactive Wrapper module is the interactive and layout-support surface assembled by the OpenFrame OSS Frontend from the `@flamingo-stack/openframe-frontend-core` artifact. Its named entry point is `InteractiveWrapper`, with pre-configured `InteractivePresets` for cards, navigation items, inputs, and toggles.

The module tree also groups the shared page chrome, loading primitives, navigation shell, meeting scheduler, logging, and supporting display components that are available alongside the wrapper in the same frontend-core dependency. The application consumes the frontend-core package through the pinned npm preview artifact documented in the repository ecosystem facts.

> **Scope note:** The provided core source is from `flamingo-stack/openframe-oss-lib`, not this repository. The source links below therefore point to the library repository and commit supplied in the component headers.

## Module Role

The module provides two related capabilities:

1. **Interaction state composition** through `InteractiveWrapper`, which turns a chosen HTML element into a hover, focus, press, ripple, loading, disabled, and active-state surface.
2. **Reusable application chrome** through the surrounding layout and navigation components represented in the module tree, including page containers, title blocks, back navigation, loading regions, work-area columns, and scheduler flows.

The interactive wrapper itself is intentionally small. It delegates state tracking to `useInteractiveState`, merges the returned state classes and styles with caller classes, and preserves the caller's element choice through the `as` prop.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["OpenFrame Frontend Consumer"] --> Artifact["openframe-frontend-core Artifact"]
    Artifact --> Wrapper["InteractiveWrapper"]
    Wrapper --> StateHook["useInteractiveState"]
    Wrapper --> Styling["cn and State Classes"]
    Wrapper --> Ripple["Ripple Effect"]
    Wrapper --> Loading["Loading Overlay"]
    Wrapper --> Presets["InteractivePresets"]
    Presets --> Card["Card"]
    Presets --> NavItem["NavItem"]
    Presets --> Input["Input"]
    Presets --> Toggle["Toggle"]
    Wrapper --> DOM["Selected HTML Element"]
```

`InteractiveWrapper` is a client component. The wrapper is rendered as the requested intrinsic element, while the interaction hook owns the transient state and event handlers. The wrapper adds visual feedback without forcing consumers to implement separate state machines for each interactive surface.

## Interactive Wrapper

Source: [Interactive Wrapper](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/interactive-wrapper.tsx)

### Responsibilities

`InteractiveWrapper` accepts normal `HTMLAttributes<HTMLDivElement>` plus wrapper-specific behavior:

- `as` selects the intrinsic element, defaulting to `div`.
- `interactive` preserves the public option shape used by existing `Interactive.Card`, `Interactive.Button`, and `Interactive.NavItem` call sites. The current implementation intentionally does not pass this object to the state hook because the hook currently tracks hover, focus, and press without accepting options.
- `showRipple` controls whether a press ripple is mounted when a ripple position exists.
- `rippleColor` customizes the ripple surface and defaults to `currentColor`.
- `focusable` adds keyboard focus styling and sets `tabIndex` to `0`.
- `loading` and `disabled` synchronize those states with `useInteractiveState`.
- `active` maps to `aria-pressed`.
- `onStateChange` receives the current `InteractiveState` whenever the hook state changes.
- `ref` is merged with the hook's internal ref, allowing callers to observe the rendered interactive element.

The implementation uses `React.createElement` rather than JSX for the polymorphic element. This avoids resolving a `ref` and prop bag against the intersection of all possible intrinsic elements in the `as` union.

### Rendered State

The wrapper always starts with the shared `interactive-wrapper` and positioning classes, then adds state classes from `getStateClasses()`. Inline styles combine state styles from `getStateStyles()` with caller-provided styles, with caller styles applied last.

The resulting element receives:

- Hook event handlers for interaction tracking.
- A composed `onClick` that records the press before invoking the caller callback.
- `aria-disabled`, `aria-busy`, and `aria-pressed` state attributes.
- A focus target when `focusable` is enabled.
- The caller's remaining props, excluding the consumed wrapper options.

### Press Flow

```mermaid
sequenceDiagram
    participant User as "User"
    participant Element as "Interactive Element"
    participant Hook as "useInteractiveState"
    participant Wrapper as "InteractiveWrapper"
    participant Consumer as "Consumer Callback"

    User->>Element: Pointer or keyboard interaction
    Element->>Hook: Handler records hover, focus, or press
    Hook-->>Wrapper: State, classes, styles, ripple position
    Wrapper-->>Element: Re-rendered visual and ARIA state
    User->>Element: Click
    Element->>Hook: Record click press
    Element->>Wrapper: Composed onClick runs
    Wrapper->>Consumer: Invoke onClick when not prevented
```

## Ripple And Loading Feedback

### Ripple Effect

`RippleEffect` is a local implementation detail. It is mounted after the wrapper's children when `showRipple` is true and `ripplePosition` is available. The effect is absolutely positioned at the interaction point, translated by half its size, and animated with the `ripple-expand` animation for 0.6 seconds. The ripple is pointer-transparent and uses the caller's color or `currentColor`.

Because the wrapper has `relative overflow-hidden`, the effect remains clipped to the interactive surface. The ripple is visual feedback only and does not alter the event target or accessibility tree.

### Loading Overlay

When `loading` is true, the wrapper appends an absolute, pointer-transparent overlay using the shared `LIVE_PULSE_CLASS`. The overlay uses the current text color with reduced opacity, so the loading treatment inherits the component's visual context. The wrapper also exposes `aria-busy="true"` and synchronizes loading with the interaction hook.

The implementation keeps the child content mounted while the overlay is present. This preserves component state and prevents a loading transition from remounting the consumer's subtree.

## Interactive Presets

`InteractivePresets` packages common wrapper configurations. Each preset is a `forwardRef` component and sets a display name for debugging and React DevTools.

| Preset | Rendered Element | Default Behavior | Primary Use |
|---|---|---|---|
| `Card` | `div` | Rounded card, border, card background, padding, focusable button semantics | Clickable content cards |
| `NavItem` | `a` | Block link styling, subdued text, focusable navigation semantics | Navigation rows and links |
| `Input` | `input` | Focus-enhanced input styling, color shifts, accessibility enhancements | Interactive text entry |
| `Toggle` | `div` | Switch role, checked-dependent track and thumb position, haptic-feedback option | Toggle controls |

### Card

`InteractivePresets.Card` enables focusability, assigns `role="button"`, and applies card tokens. It is appropriate for a card that performs an action rather than a passive information card. Consumers should provide an action callback and should keep the card's keyboard behavior aligned with the chosen button semantics.

### Nav Item

`InteractivePresets.NavItem` forces `as="a"`, applies link-oriented typography, and keeps the wrapper's interaction feedback. Since the preset renders an anchor, consumers should pass link-compatible attributes such as `href` and avoid treating it as a generic `div`.

### Input

`InteractivePresets.Input` forces `as="input"` and enables focus-related behavior without enabling animation. The preset supplies the base width, border, background, padding, and foreground tokens, while caller classes can extend or override the presentation.

### Toggle

`InteractivePresets.Toggle` renders a switch-like `div` with `role="switch"`, `aria-checked`, a colored track, and a translated thumb. The `checked` prop is consumed by the preset and is not forwarded to the DOM. The wrapper's `active` prop remains available through the rest props, but `aria-checked` is the toggle-specific state exposed by this preset.

## Accessibility Contract

The wrapper contributes state semantics but does not infer a complete control contract for every `as` value. Consumers remain responsible for choosing an appropriate element and role.

- Use `focusable` when the surface must be reachable by keyboard navigation.
- Use `role="button"` for clickable non-button elements, as the `Card` preset does.
- Use `role="switch"` and `aria-checked` for toggle semantics, as the `Toggle` preset does.
- `aria-disabled`, `aria-busy`, and `aria-pressed` reflect wrapper state when supplied.
- Ripple and loading overlays are pointer-transparent and should not interfere with focus or click handling.
- The composed click handler calls the caller's `onClick` only when the event has not already been prevented.

The wrapper does not automatically prevent clicks while `disabled` is true. A consumer that needs disabled behavior must ensure the underlying element or callback enforces it, in addition to the ARIA state.

## Dependency Relationships

The module tree places the wrapper next to a broad set of frontend-core capabilities. The following relationships describe the provided source without claiming that every listed component is called directly by `InteractiveWrapper`.

```mermaid
flowchart LR
    Wrapper["Interactive Wrapper"] --> HookFamily["Frontend Core Hooks"]
    Wrapper --> UiFamily["UI And Skeleton Primitives"]
    Layout["Page Layout Components"] --> Heading["Page Heading And Title"]
    Layout --> Back["Back Navigation"]
    Layout --> DataSync["Page Data Sync"]
    Loading["Loading Components"] --> Skeleton["Unified Skeleton"]
    Loading --> Region["Loading Region"]
    Navigation["Navigation Components"] --> Header["Application Header"]
    Navigation --> WorkArea["Work Area And Side Panels"]
    Scheduler["Meeting Scheduler"] --> Context["Context Panel"]
    Scheduler --> Slot["Slot Picker"]
    Scheduler --> Booking["Booking Form"]
    Scheduler --> Confirmation["Confirmation"]
    Artifact["Frontend Core Artifact"] --> Wrapper
    Artifact --> Layout
    Artifact --> Loading
    Artifact --> Navigation
    Artifact --> Scheduler
```

### Direct Wrapper Dependencies

- `useInteractiveState` supplies state, event handlers, state classes, state styles, ripple coordinates, and loading or disabled setters.
- `cn` combines static and caller-provided class names.
- `LIVE_PULSE_CLASS` supplies the loading overlay's shared pulse treatment.
- React's `forwardRef`, effects, and `createElement` provide ref forwarding, synchronization, and polymorphic rendering.

### Adjacent Layout And Loading Families

The module tree includes page primitives that establish consistent application chrome:

- `PageLayout` and `TitleBlock` provide the canonical page title, subtitle, image, actions, loading, and back-button arrangement.
- `PageContainer` and its list, detail, form, and content variants provide container-level structure. The source marks these legacy wrappers as deprecated in favor of `PageLayout`.
- `PageShell` and `ArticleDetailLayout` establish the main landmark and content width for shell and article pages.
- `ColumnBackSlot` moves a page's back action and breadcrumbs into an enclosing work-area column header without remounting the page.
- `PageDataSyncProvider` and `PageDataSyncRow` coordinate synchronization metadata between a page header and a list.
- `LoadingRegion` announces loading once for assistive technology, while `UnifiedSkeleton` and text skeletons provide visual placeholders.

### Navigation And Work-Area Families

The navigation components represented in the tree form the application shell around page content:

- `AppHeader` composes global search, organization filtering, notifications, ticket alerts, user controls, and the Mingo launcher.
- `AppLayout` coordinates the sidebar, header, page column, optional chat column, side panel, composer dock, drawer, and mobile menu.
- `AppLayoutWorkArea` manages chat and page columns, including split mode, resize behavior, and squeezed-column scrolling.
- `AppLayoutSidePanel` manages docked, full, hidden, and overlay side-panel modes.
- `AppLayoutDrawer` provides an in-layout drawer that portals into the main area while leaving the header and sidebar visible.
- `AppColumnHeader` renders the title, breadcrumbs, back cell, action cells, layout control, and close control for a work-area column.

These shell components are separate from the wrapper's interaction state, but they provide the surfaces on which interactive presets can be used.

## Meeting Scheduler Family

The tree also includes a complete meeting scheduler family supplied by the same frontend-core artifact. It is a stateful, host-proxy-driven flow rather than a direct dependency of `InteractiveWrapper`.

`HubSpotMeetingScheduler` implements the slot-first default flow and an opt-in details-first flow. It uses `SchedulerContextPanel`, `SlotPicker`, `BookingForm`, and `Confirmation` to move through selection, attendee details, and success. It supports loading-preserving skeletons, timezone-aware labels, booking error recovery, bot-protection signals, consent handling, and a fallback link when native booking cannot be reproduced safely.

`MeetingSchedulerDirectory` supplies a paginated list of scheduling links. `MeetingSchedulerModal` wraps the modal layout and closes after a confirmed booking. `SCHEDULER_FLOW_PRESETS` is the source of truth for the initial step, reserved height, submit label, and optional footer note for each flow.

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Slot: "Availability is usable"
    Loading --> Unavailable: "Fetch fails or native form is unsafe"
    Slot --> Details: "Slot selected in slot-first flow"
    Details --> Slot: "Back or slot conflict"
    Details --> Confirmed: "Booking accepted"
    Slot --> Confirmed: "Slot submits in details-first flow"
    Confirmed --> Slot: "Book another"
    Unavailable --> [*]
```

## Logging And Supporting Components

The module tree includes reusable components for operational and supporting surfaces:

- `LogsList` renders a bounded, scrollable log frame with loading rows, empty state, severity dots, timestamps, and tool icons.
- `LogSeverityDot` maps a log severity to a colored dot and provides a same-footprint skeleton while loading.
- `MediaCarousel` provides a single-slide media viewer with images, video routing, dots, keyboard controls, arrows, touch swipes, and broken-image recovery.
- `MetricValue` displays a compact value-label pair and preserves its footprint with a text skeleton.
- `MSPDisplay` renders an organization avatar and name with a loading form.
- `MingoLink` provides a quiet, branded link or button to Mingo with a loading state.
- `MadeWithLove` renders the Flamingo attribution link with responsive sizing.
- Account navigation components compose avatars and action menus for signed-in user controls.

These components follow the same design-system principles as `InteractiveWrapper`: shared ODS tokens, explicit loading forms, stable footprints, and accessible interactive semantics.

## Integration Guidance

### Choosing A Primitive

Use `InteractiveWrapper` when a surface needs the shared interaction state machine and can be represented by one intrinsic element. Use a preset when its semantics and base styling match the intended surface. Use a dedicated UI primitive when the control needs domain behavior that the wrapper does not provide, such as form validation, menu focus management, or asynchronous submission.

### Polymorphic Rendering

Set `as` only to an intrinsic element supported by the wrapper's prop contract. When using `NavItem`, provide anchor attributes. When using `Input`, provide input attributes. Avoid passing wrapper-only options through a spread object that could reach the DOM.

### State Ownership

Treat `loading`, `disabled`, and `active` as inputs owned by the consuming feature. `InteractiveWrapper` reflects those values and reports interaction state, but it does not own application data or perform asynchronous work. Keep business state outside the wrapper and use `onStateChange` only when a parent needs to observe the interaction state.

### Ref Usage

The forwarded ref resolves to the internal interactive element. This is useful for focus management and measurement, especially when a preset renders a non-`div` intrinsic element.

## Operational Considerations

- The module runs through the frontend-core artifact consumed by the web application; it is not an independently published application module in this repository.
- The ecosystem facts identify the consumed npm artifact as `@flamingo-stack/openframe-frontend-core` at the pinned preview URL supplied by the repository graph.
- The wrapper's `interactive` prop is compatibility-preserving today. Do not assume that its options currently alter hook behavior without verifying the hook implementation.
- The page layout source explicitly marks `PageLayout` and `TitleBlock` as frozen. Changes to those components can affect many consumers and should not be treated as local wrapper changes.
- Loading components are designed to avoid layout shifts and duplicate screen-reader announcements. New consumers should preserve those conventions rather than replacing them with ad hoc placeholders.

## Source References

- [Interactive Wrapper Source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/interactive-wrapper.tsx)
- [Page Layout Source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/layout/page-layout.tsx)
- [Title Block Source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/layout/title-block.tsx)
- [Application Layout Source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/navigation/app-layout.tsx)
- [Meeting Scheduler Source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/meeting-scheduler/index.tsx)
