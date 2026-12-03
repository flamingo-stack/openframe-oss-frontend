# Ui Announcement Bar View

The Ui Announcement Bar View module provides the shared, presentational strip used for announcements and notifications in OpenFrame applications. It defines the contract and layout behavior for a compact, single-line announcement bar with optional leading content, message, primary action, and dismissal affordance.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by this repository's web application. The component does not fetch data, persist state, navigate, or decide whether an announcement is visible. Those responsibilities remain with the consuming application.

Source implementation: [Announcement Bar View in OpenFrame Frontend Core](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/announcement-bar-view.tsx)

## Purpose And Scope

Ui Announcement Bar View standardizes the visual and interaction shell for an announcement surface:

- Maintains a deliberate 44 pixel minimum-height, one-line strip.
- Provides responsive spacing and alignment for content at all viewport widths.
- Shows the primary action inline at the `md` breakpoint and above.
- Converts the content row into the touch target below `md` while retaining an accessible action control.
- Keeps a trailing adornment, such as a dismiss button, outside the content-row tap target.
- Lets consumers provide surface colors, theme scope, content, and state management.

It is intentionally not an announcement data model, announcement store, cache, API client, or navigation component.

## Architecture Overview

The module is a small view layer in the Frontend Core library. Its consumer owns the announcement state and supplies React nodes through the component contract. The view owns only layout, breakpoint-gated interaction, and event containment.

```mermaid
flowchart LR
    Consumer["Application Consumer"] -->|"Provides props and state"| View["Announcement Bar View"]
    View -->|"Uses responsive breakpoint"| Media["Media Query Breakpoints"]
    View -->|"Combines class names"| Classes["Class Name Utility"]
    View -->|"Renders slots"| Surface["Announcement Surface"]
    Consumer -->|"Owns dismissal and action behavior"| State["Application State"]
```

The module is published as part of the `@flamingo-stack/openframe-frontend-core` artifact. In this repository, it is an upstream library capability rather than a locally implemented application feature.

## Component Anatomy

The rendered structure has three layout levels:

1. **Outer strip**: A full-width flex container with a 44 pixel minimum height. Consumer-provided surface classes and inline styles are applied here.
2. **Content row**: A flexible, padded row containing the leading adornment, message, and action block. It receives the below-`md` click handler.
3. **Trailing slot**: An optional, non-flexing wrapper for a dismiss control or other trailing affordance. It is outside the content-row click target.

```mermaid
flowchart TD
    Strip["Outer announcement strip"] --> Content["Flexible content row"]
    Strip --> Trailing["Trailing adornment wrapper"]
    Content --> Leading["Leading adornment"]
    Content --> Message["One-line message"]
    Content --> Action["Primary action"]
    Trailing --> Dismiss["Dismiss or trailing control"]
```

## Public Contract

The module exposes the `AnnouncementBarViewProps` interface. The component accepts the following inputs:

| Prop | Type | Behavior |
| --- | --- | --- |
| `startAdornment` | `ReactNode` | Optional leading slot, normally an icon or compact visual marker. It does not shrink. |
| `title` | `string` or `ReactElement` | Announcement message. A string receives the component's one-line truncation treatment. An element lets the consumer control internal markup while the containing region remains width-constrained. |
| `actionBlock` | `ReactElement` | Optional primary CTA. It is inline from `md` upward and visually hidden below `md`, where the content row takes over as the tap target. |
| `endAdornment` | `ReactElement` | Optional trailing control, typically dismissal. It remains outside the content-row click handler at every breakpoint. |
| `onContentClick` | `() => void` | Optional mobile-width callback. It runs only below `md`; it is not called from the content row at `md` or wider. |
| `contentClassName` | `string` | Additional classes for the padded content row. |
| `className` | `string` | Additional classes for the outer strip, commonly used for surface styling. |
| `style` | `CSSProperties` | Inline styles for the outer strip. |

The component also exports the `ANNOUNCEMENT_BAR_HEIGHT_CLASS` constant, whose value is `min-h-11`. This shared height marker is intended to keep the live bar and representations such as loading previews aligned.

## Responsive Interaction Model

The responsive behavior is the defining interaction rule of the module.

### At `md` And Above

- The content row is informational and does not invoke `onContentClick`.
- The `actionBlock` is visible as an inline compact CTA after the title.
- The CTA owns the primary action.
- The trailing adornment remains independently interactive.

### Below `md`

- The `actionBlock` is visually hidden from normal layout.
- The content row becomes the tap target when `onContentClick` is supplied.
- The callback is guarded with `window.matchMedia` so the same handler cannot act as a desktop content-row action.
- The action remains reachable to keyboard and assistive-technology users because it is visually hidden with `sr-only` rather than removed with `display: none`.
- When the action receives focus, the wrapper becomes visible with `focus-within:not-sr-only`.
- Click propagation from the action wrapper is stopped so activating the revealed CTA does not also invoke the row callback.

```mermaid
flowchart TD
    Start["User interacts with announcement bar"] --> Breakpoint{{"Viewport below md?"}}
    Breakpoint -->|"Yes"| Mobile["Content row is the tap target"]
    Mobile -->|"Tap row"| MobileAction["Invoke onContentClick"]
    Mobile -->|"Focus or activate CTA"| AccessibleAction["Reveal and invoke actionBlock"]
    Breakpoint -->|"No"| Desktop["Inline CTA is visible"]
    Desktop -->|"Activate CTA"| DesktopAction["Invoke actionBlock"]
    Desktop -->|"Activate content row"| NoOp["Do not invoke onContentClick"]
```

The breakpoint test is performed when the content-row event occurs. This avoids making the callback permanently desktop-specific if the viewport changes after render.

## Layout And Sizing Invariants

The source implementation documents a set of design invariants that should be treated as part of the component contract:

- The strip remains a single line with a 44 pixel minimum height.
- String titles use the `text-h6` treatment and truncate rather than wrapping.
- The leading icon slot is responsible for sizing its own icon. The documented target is 20 pixels below `md` and 24 pixels from `md` upward.
- The primary CTA remains compact and is not replaced with a stacked or full-width mobile button.
- The content row uses responsive ODS spacing tokens. Edge padding, gaps, CTA offset, and small vertical padding step at the same responsive boundary as `md`.
- When there is no trailing adornment, the content row adds its own right edge padding so text and action content do not sit flush against the strip edge.
- When a trailing adornment exists, its wrapper supplies the trailing inset and preserves an independent hit area.

These constraints are intentional. The component source explicitly identifies the 44 pixel, one-line design as the approved source of truth; consumers should not infer a redesign from a new mockup or independently alter these dimensions through wrapper styles.

## Rendering And Data Flow

Ui Announcement Bar View receives already-prepared content. It does not transform announcement records or select an announcement. A typical flow is:

```mermaid
flowchart LR
    Provider["Announcement provider"] --> Selection["Visibility and selection state"]
    Selection --> Consumer["Application consumer"]
    Consumer --> Props["View props"]
    Props --> Render["Announcement Bar View render"]
    Render --> User["User sees message and controls"]
    User --> Callback["Consumer callback"]
    Callback --> Selection
```

The callback path is intentionally inverted: the view reports interaction, and the consumer decides whether to open a destination, dismiss the announcement, update analytics, or perform another action.

## Dependency Boundaries

The implementation has two direct internal dependencies:

- **Responsive breakpoint definitions**: The `breakpoints` value from the Frontend Core media-query hook supplies the `md` media query used to distinguish the mobile interaction model from the desktop interaction model.
- **Class-name composition**: The `cn` utility combines fixed layout classes with consumer-provided class names and conditional padding classes.

React supplies the rendering primitives and types. The view does not directly depend on a data service, browser storage, router, notification service, or announcement API.

```mermaid
flowchart TD
    View["Announcement Bar View"] --> React["React rendering and types"]
    View --> Breakpoints["Frontend Core media-query breakpoints"]
    View --> ClassNames["Frontend Core class-name utility"]
    View -.-> Data["No direct data or storage dependency"]
    View -.-> Router["No direct navigation dependency"]
```

## Accessibility Behavior

The component's interaction structure is designed around both touch and keyboard use:

- The mobile content row can provide a large touch target without removing the real CTA from the accessibility tree.
- The CTA wrapper uses a screen-reader-only state below `md` and reveals the control when focus enters it.
- The action wrapper stops propagation so keyboard activation of the CTA does not trigger the row-level callback as a second action.
- The trailing adornment is outside the content row, preventing a dismiss control from being interpreted as an activation of the announcement action.
- Consumers should provide an appropriately labelled interactive element inside `actionBlock` and `endAdornment`. The view does not generate labels, buttons, or accessible names itself.
- Consumers should avoid placing unrelated interactive controls inside `title`, because the title region is treated as one constrained content unit and may be truncated.

## Consumer Integration

A consumer supplies the surface treatment and owns action behavior. The following example shows the intended composition without prescribing a particular button or icon library.

```tsx
<AnnouncementBarView
  className="announcement-surface"
  startAdornment={<AnnouncementIcon />}
  title="A new workflow is available"
  actionBlock={
    <button type="button" onClick={openWorkflow}>
      Open workflow
    </button>
  }
  endAdornment={
    <button type="button" aria-label="Dismiss announcement" onClick={dismissAnnouncement}>
      ×
    </button>
  }
  onContentClick={openWorkflow}
/>
```

For a custom title treatment, pass a React element rather than a string. This is useful when the consumer needs a bold lead-in and an inline description, while still keeping the entire title area within the row's width constraints.

```tsx
<AnnouncementBarView
  title={
    <span>
      <strong>Maintenance notice</strong> Service may be briefly unavailable.
    </span>
  }
/>
```

The mobile callback and the desktop CTA should normally represent the same primary intent. If they intentionally differ, document that distinction in the consuming feature because the component treats the mobile row as the replacement for the hidden CTA.

## State Ownership

The module is stateless. Consumers are responsible for:

- Selecting the active announcement.
- Deciding whether the bar is mounted.
- Loading or refreshing announcement content.
- Recording dismissal state.
- Executing CTA behavior.
- Choosing whether action links open in the current context or a new context.
- Reporting analytics and handling failures.

This separation makes the view reusable across application surfaces and prevents presentation code from acquiring persistence or navigation policy.

## Testing Guidance

Tests for consumers or wrappers should verify behavior at the contract boundary rather than duplicate the library's styling implementation:

1. Render a string title and verify the title is present in the compact bar.
2. Render a React-element title and verify custom markup is preserved.
3. Render the component without `endAdornment` and verify the consumer's content-row styling still has a trailing inset if layout assertions are required.
4. At a viewport below `md`, activate the content row and verify `onContentClick` runs.
5. At `md` or wider, activate the content row and verify `onContentClick` does not run.
6. Activate the CTA and verify the action runs without also invoking the row callback.
7. Activate the trailing control and verify it remains independent of the content-row callback.
8. Verify the CTA remains keyboard-reachable below `md` even though it is visually hidden in its normal state.
9. Verify the outer strip retains the approved minimum-height class and the title remains one line.

Because the component calls `window.matchMedia` during interaction, browser-like test environments should provide a compatible `matchMedia` implementation or mock it with the desired `md` result.

## Maintenance Rules

When changing this module, preserve the following boundaries:

- Keep data fetching, storage, and routing in consumers.
- Keep the action and dismissal controls supplied by consumers so their labels and semantics remain feature-specific.
- Preserve the distinction between the content-row target and the trailing adornment.
- Do not make the CTA a full-width stacked mobile control.
- Do not increase the strip height or title scale without explicit design ownership approval.
- Keep breakpoint behavior aligned with the shared `md` definition rather than introducing a second viewport threshold.
- If layout changes are necessary, update loading or preview shapes that rely on the shared height constant as part of the same change.

## Operational Summary

Ui Announcement Bar View is a focused presentation primitive:

- **Input**: Consumer-owned slots, callbacks, classes, and styles.
- **Output**: A responsive, accessible, one-line announcement strip.
- **State**: None inside the component.
- **Primary interaction**: Inline CTA on desktop, content-row tap target on smaller screens.
- **Secondary interaction**: Independent trailing adornment.
- **Runtime dependencies**: React, shared breakpoint definitions, and the shared class-name utility.
- **Source artifact**: `@flamingo-stack/openframe-frontend-core`, consumed by the web application.
