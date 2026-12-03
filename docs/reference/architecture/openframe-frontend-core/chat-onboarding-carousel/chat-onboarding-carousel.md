# Chat Onboarding Carousel

The Chat Onboarding Carousel is a reusable, client-side React component for introducing users to chat in a controlled sequence of informational cards. It displays one step at a time, keeps adjacent cards partially visible as visual context, provides step indicators and Previous or Next controls, and replaces Next with a completion action on the final step.

The component is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its implementation is maintained in the [onboarding carousel source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/onboarding-carousel.tsx).

## Purpose And Scope

The Chat Onboarding Carousel is presentation and interaction logic for an introductory chat experience. It does not fetch onboarding content, persist progress, create a chat dialog, or navigate between routes. The host application owns those concerns and supplies the ordered steps and the final `onComplete` callback.

The component is designed around these behaviors:

- One active card is centered in the viewport.
- Neighboring cards remain on the same horizontal track and peek through the edge fades.
- The active index is local React state, initialized to the first step.
- Navigation is clamped to the first and last valid indexes.
- The final step uses a completion label and invokes `onComplete`.
- There is no skip action, so the supplied sequence is intentionally linear.
- Arrow Left and Arrow Right provide keyboard navigation.
- Inactive slides are hidden from assistive technology and made inert.
- Reduced-motion preferences disable the transform transition.

## Package And Source Boundary

| Item | Value |
| --- | --- |
| Owning library | `@flamingo-stack/openframe-frontend-core` |
| Consuming application | OpenFrame OSS Frontend |
| Pinned package reference | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977` |
| Source module | `src/components/chat/onboarding-carousel.tsx` |
| Runtime model | Client-side React component |
| External data access | None in this component |
| Persistence | None in this component |

The component imports two library-local building blocks: the `cn` class-name utility and the shared `Button` UI primitive. Their implementations are not part of the supplied core component set, so this document describes their role without assuming additional behavior beyond class composition and button rendering.

## Architecture Overview

The carousel is a self-contained view layer. The host provides content and a completion callback, while the component owns the active step and translates that state into slide visibility, track position, indicators, and button labels.

```mermaid
flowchart LR
    Host["Host chat surface"] -->|"steps and onComplete"| Carousel["OnboardingCarousel"]
    Carousel --> State["Local active index"]
    State --> Track["Horizontal slide track"]
    State --> Indicators["Step indicators"]
    State --> Controls["Previous and Next controls"]
    Carousel --> Accessibility["Carousel accessibility state"]
    Carousel --> Styling["cn utility and Button primitive"]
    Controls -->|"final step"| Complete["Host completion behavior"]
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `OnboardingCarousel` | Owns active-step state, navigation, rendering, focus-preserving boundary behavior, and accessibility metadata. |
| `OnboardingCarouselStep` | Defines the content contract for one slide: identity, icon, title, and optional description. |
| `OnboardingCarouselProps` | Defines the host integration contract, including labels, accessible name, styling, and completion behavior. |
| `Button` | Provides the shared button surface used by indicators and navigation controls. |
| `cn` | Combines the component's fixed utility classes with the optional host `className`. |

## Public API

### `OnboardingCarouselStep`

Each entry in `steps` has the following shape:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Stable React key for the slide. It should be unique within the supplied array. |
| `icon` | `ReactNode` | Yes | Glyph rendered in the 64-pixel icon tile. The component documentation recommends supplying it sized to 28 pixels. |
| `title` | `ReactNode` | Yes | Heading content rendered as the slide title. |
| `description` | `ReactNode` | No | Optional supporting content rendered below the title. Whitespace is preserved with `whitespace-pre-line`. |

Because `title` and `description` accept `ReactNode`, the host can provide plain text or composed content. The host remains responsible for keeping the content appropriate for an onboarding card and for supplying meaningful accessible text.

### `OnboardingCarouselProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `steps` | `OnboardingCarouselStep[]` | None | Ordered cards in the carousel. The component assumes the array contains at least one step. |
| `onComplete` | `() => void` | None | Callback invoked when the primary action is pressed on the last step. |
| `completeLabel` | `string` | `Start Chat` | Label for the last step's primary action. |
| `previousLabel` | `string` | `Previous Step` | Label for the secondary navigation action. |
| `nextLabel` | `string` | `Next Step` | Label for the primary navigation action before the last step. |
| `label` | `string` | `Introduction` | Accessible name applied to the carousel region. |
| `className` | `string` | None | Additional class names applied to the outer section. |

A typical host integration supplies the content and transitions to the chat surface from `onComplete`:

```tsx
<OnboardingCarousel
  steps={steps}
  onComplete={openChat}
  completeLabel="Start Chat"
  label="Chat introduction"
/>
```

The callback is deliberately side-effect-free from the carousel's perspective. It can open a chat panel, replace an empty state, or perform another host-defined transition.

## State And Navigation Model

The component stores only `index`, initialized to `0`. The last valid index is computed as `steps.length - 1`. Derived flags determine whether the current step is the first or last step.

All index changes pass through `goTo`, which clamps the requested value between `0` and `lastIndex`. This means button clicks, dot clicks, and arrow-key navigation share the same boundary behavior.

```mermaid
stateDiagram-v2
    [*] --> First
    First --> Middle: "Next or Arrow Right"
    Middle --> First: "Previous or Arrow Left"
    Middle --> Middle: "Choose indicator"
    Middle --> Last: "Next or Arrow Right"
    Last --> Middle: "Previous or Arrow Left"
    Last --> [*]: "Complete action"
```

The diagram represents the general flow for multiple steps. For a single-step input, the component remains on the only step and the primary action immediately uses `completeLabel`.

### Navigation Rules

1. **Next control:** increments the index unless the current step is last.
2. **Previous control:** decrements the index unless the current step is first.
3. **Indicator control:** moves directly to the selected step.
4. **Arrow Right:** requests the next step and prevents the browser's default key behavior.
5. **Arrow Left:** requests the previous step and prevents the browser's default key behavior.
6. **Completion:** on the last step, the primary button invokes `onComplete` instead of changing the index.
7. **Boundary handling:** clamping keeps the index valid even when a boundary control is activated.

The Previous button uses `aria-disabled` rather than the native `disabled` attribute. This communicates the boundary state while preserving the button's focus behavior when users interact with it at the first step.

## Rendering And Layout

The rendered structure has four logical layers:

1. **Outer carousel region:** a flexible vertical section with the accessible carousel name and keyboard handler.
2. **Slide area:** an overflow-hidden viewport containing the translated horizontal track and two non-interactive edge fades.
3. **Progress area:** a polite live announcement followed by one indicator button per step.
4. **Action area:** Previous and a context-sensitive primary action.

The track uses two CSS custom properties:

- `--onboarding-card-w` is `min(600px, calc(100% - 2 * var(--spacing-system-xl)))`.
- `--onboarding-gap` is `var(--spacing-system-lf)`.

The first card receives a calculated left margin to center the track. The transform then moves the track by the active index multiplied by the card width plus the gap. Keeping the width, gap, and transform formula together prevents the visible card size and movement distance from drifting apart.

```mermaid
flowchart TD
    Viewport["Overflow-hidden slide viewport"] --> Track["Translated horizontal track"]
    Track --> PreviousCard["Previous card peek"]
    Track --> ActiveCard["Centered active card"]
    Track --> NextCard["Next card peek"]
    Viewport --> LeftFade["Left edge fade"]
    Viewport --> RightFade["Right edge fade"]
    ActiveCard --> StepContent["Icon, title, and description"]
```

Cards stretch through the flexible height provided by the parent. Card padding, icon tile size, dots, and action controls retain their intended sizes while the card region absorbs available height. The action controls wrap when necessary and use a fixed width of 200 pixels each.

## Accessibility Design

The component explicitly models the carousel for assistive technology:

- The root section uses `aria-roledescription="carousel"` and a configurable `aria-label`.
- Every slide uses `role="group"`, `aria-roledescription="slide"`, and an ordinal label such as `1 of 3`.
- Only the current slide is exposed with `aria-hidden="false"`; inactive slides use `aria-hidden="true"`.
- Inactive slides also receive `inert`, preventing interaction with their descendants.
- The current indicator uses `aria-current="step"`.
- Each indicator has an explicit label such as `Go to step 2`.
- The live region announces the current step and title with `aria-live="polite"` because changing CSS visibility alone is not reliably announced.
- Arrow-key handling is attached to the carousel region, allowing keyboard users to move through the sequence without requiring a pointer.
- The two visual edge fades have `pointer-events-none`, so they cannot intercept interaction.

The implementation uses the current step's `title` in the live region. Hosts should therefore provide titles that make sense when read independently of the visual card.

## Interaction Flow

```mermaid
sequenceDiagram
    participant User
    participant Carousel
    participant Track
    participant Host
    User->>Carousel: Presses Next or Arrow Right
    Carousel->>Carousel: Clamp requested index
    Carousel->>Track: Recompute transform
    Track-->>Carousel: Show current card and neighboring peeks
    Carousel-->>User: Update indicator and live announcement
    User->>Carousel: Presses primary action on final step
    Carousel->>Host: Invoke onComplete
    Host-->>User: Start or reveal chat experience
```

Indicator clicks follow the same state update path as the navigation buttons, except that they pass the selected indicator index directly.

## Completion Semantics

Before the last step, the primary button displays `nextLabel` and advances the carousel. On the last step, it displays `completeLabel` and invokes `onComplete` without automatically changing state. This lets the host decide whether completion opens a chat, changes the surrounding view, or performs another action.

There is no skip callback or skip button. If an experience needs dismissal or an optional introduction, that policy must be implemented by the parent surface around the carousel rather than inferred from this component.

## Motion And Responsive Behavior

The track uses a 300-millisecond ease-out transform transition. The `motion-reduce:transition-none` utility removes that transition for users who request reduced motion. The component does not implement its own resize observer or breakpoint logic. Width responsiveness comes from the CSS calculation and the full-width track.

At narrower widths, the card width resolves to the available width minus the configured horizontal spacing. At wider widths, the card is capped at 600 pixels, leaving room for the neighboring-card peek effect. The edge fades remain 120 pixels wide.

## Data Flow And Side Effects

```mermaid
flowchart LR
    Steps["Host-provided steps"] --> Render["Render cards and indicators"]
    Input["Pointer or keyboard input"] --> Clamp["goTo clamp"]
    Clamp --> Index["Local index state"]
    Index --> Render
    Index --> Live["Polite step announcement"]
    Index --> Labels["Boundary flags and button labels"]
    Final["Final primary action"] --> Complete["onComplete callback"]
    Complete --> HostEffect["Host-defined chat transition"]
```

The component has no network, storage, timer, analytics, or router side effects. Its only externally visible side effect is the invocation of `onComplete` when the final action is activated.

## Integration Guidance

### Supplying Steps

- Keep every `id` unique and stable across renders.
- Order steps in the exact sequence users should follow.
- Use concise titles because they appear in the live announcement.
- Treat descriptions as optional supporting context rather than the only source of meaning.
- Size icons for the 28-pixel recommendation so they fit comfortably inside the 64-pixel tile.

### Handling Completion

The parent should make `onComplete` idempotent if opening chat can be triggered by multiple host mechanisms. The carousel itself does not disable or debounce the final action.

### Providing A Parent Height

The outer region uses `flex-1` and `min-h-0`, so it works best inside a parent that establishes a bounded or flexible height. If the parent does not provide usable height, the cards may not stretch as intended even though the carousel remains functionally usable.

### Customizing Labels

Use the label props for product terminology or localization. The component's internal accessible labels for slide numbering and indicator destinations are generated in English, so applications requiring localized accessibility text may need a localized variant or a future API extension.

## Edge Cases And Maintenance Notes

- **Empty `steps`:** the implementation assumes at least one step. With an empty array, `lastIndex` becomes negative and the indexed live-region title is absent. Hosts should validate that at least one step is supplied.
- **One step:** the single card is both first and last. The primary action completes immediately, while the Previous action remains at the first-step boundary.
- **Changing the steps array:** the active index is not automatically reconciled when the host replaces `steps`. If a shorter array is supplied while viewing a later step, the host should remount the component or otherwise ensure the active state remains appropriate.
- **Duplicate IDs:** duplicate keys can produce unstable React reconciliation. IDs should be unique within the array.
- **Rich titles:** complex `ReactNode` titles may produce awkward live-region output. Prefer text-friendly titles for onboarding steps.
- **Inactive content:** `aria-hidden` and `inert` intentionally prevent interaction with non-current cards. Do not rely on inactive slides for simultaneous controls or forms.

## Testing Considerations

Consumers and maintainers should verify the following behavior when changing the component:

- The first card is selected on initial render.
- Next moves forward and changes to the completion action on the last card.
- Previous moves backward without losing focus at the first-step boundary.
- Indicator buttons select their corresponding cards.
- Arrow Left and Arrow Right navigate and prevent default browser behavior.
- The index never moves below zero or above the last step.
- Only the active slide is exposed and interactive.
- The live region announces the selected step.
- `onComplete` is called only by the final primary action.
- Reduced-motion styling removes the transform transition.
- A single-step carousel uses the completion label immediately.

## Source Reference

For the implementation, type definitions, class names, and inline design comments, see the verified [Chat Onboarding Carousel source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/onboarding-carousel.tsx).
