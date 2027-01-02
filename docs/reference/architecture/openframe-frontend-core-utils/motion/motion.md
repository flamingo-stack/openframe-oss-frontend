# Motion

The Motion module defines the shared animation vocabulary for OpenFrame frontend applications. It centralizes easing curves, durations, stagger timing, and the permitted amount of idle drift so that CSS transitions and script-driven animations communicate the same interaction language.

The module is provided by the `@flamingo-stack/openframe-frontend-core` library consumed by this repository. Its implementation is maintained in [`motion.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/motion.ts).

## Purpose

Motion gives UI code a small, deliberate set of timing primitives instead of allowing individual components to invent animation values. The vocabulary is designed around four principles:

- **Calm communication:** motion carries state changes without bounce or spring effects.
- **Emphasized transitions:** entrances decelerate into place, exits accelerate away, and movement uses a distinct emphasized curve.
- **Compositor-friendly animation:** the documented motion values are intended for `transform`, `opacity`, `stroke-dashoffset`, and `offset-distance`.
- **Cross-runtime parity:** the same easing values are available to CSS and the Web Animations API, with a test ensuring they remain equal.

## Architecture Overview

Motion is a leaf-level utility. It does not own animation playback, component state, or DOM lifecycle behavior. Consumers select a semantic easing name and duration, then apply those values through CSS or a script animation API.

```mermaid
flowchart LR
    Consumer["UI Component or Hook"] --> Vocabulary["Motion Vocabulary"]
    Vocabulary --> Easing["MOTION_EASING"]
    Vocabulary --> Duration["MOTION_DURATION_MS"]
    Vocabulary --> Stagger["MOTION_STAGGER_MS"]
    Vocabulary --> Drift["MOTION_IDLE_DRIFT_PX"]
    Easing --> Script["Web Animations API"]
    Easing --> Css["ODS Design Tokens"]
    Duration --> Script
    Duration --> Css
```

The module's source file is small, but its values act as a contract across the broader component and hook layers:

1. A component or hook identifies the semantic transition, such as an entry or short move.
2. It reads the matching exported value.
3. It applies the curve and duration to a compositor-friendly property.
4. CSS and script-driven animations resolve to equivalent timing behavior.

## Public Exports

### `MOTION_EASING`

`MOTION_EASING` is a readonly object containing the three approved cubic-bezier curves. The keys are also represented by the `MotionEasing` type, which is the union of `enter`, `exit`, and `move`.

| Key | Curve | Intended Use |
| --- | --- | --- |
| `enter` | `cubic-bezier(0.05, 0.7, 0.1, 1)` | Something arrives and settles into place. |
| `exit` | `cubic-bezier(0.3, 0, 0.8, 0.15)` | Something leaves quickly. |
| `move` | `cubic-bezier(0.2, 0, 0, 1)` | Something travels or changes state in place. |

The curves are semantic rather than component-specific. A new component should choose the meaning that matches its transition instead of introducing a new curve for a local visual preference.

### `MotionEasing`

`MotionEasing` is derived from the keys of `MOTION_EASING`. It provides type-safe selection of an easing curve without duplicating the accepted key names.

```typescript
import { MOTION_EASING } from '@flamingo-stack/openframe-frontend-core/utils/motion'

type MotionEasing = keyof typeof MOTION_EASING

const easingName: MotionEasing = 'enter'
const easingCurve = MOTION_EASING[easingName]
```

The import path above illustrates the library utility location. The exact package export configuration should remain the source of truth for application imports.

### `MOTION_DURATION_MS`

`MOTION_DURATION_MS` is a readonly object containing the standard durations in milliseconds.

| Key | Duration | Intended Use |
| --- | ---: | --- |
| `enter` | `450` | Entry transition. |
| `exit` | `220` | Exit transition, intentionally faster than entry. |
| `swap` | `160` | Old content leaves before replacement content arrives. |
| `moveShort` | `600` | Shortest travel between positions. |
| `moveLong` | `1200` | Long travel, such as a path across a page. |

The asymmetric `enter` and `exit` durations make exits feel immediate while giving arriving content enough time to settle. `swap` is shorter because it is intended to clear old words before new words are introduced, not to animate a full scene transition.

### `MOTION_STAGGER_MS`

`MOTION_STAGGER_MS` is `90` milliseconds. It is the interval between members of a group entering one after another, such as a wave across several faces or repeated UI elements.

Staggering should support hierarchy and continuity. It should not cause a large collection to become unnecessarily slow; consumers should use it for a bounded group and avoid compounding it across nested lists.

### `MOTION_IDLE_DRIFT_PX`

`MOTION_IDLE_DRIFT_PX` is `4` pixels. It defines the maximum drift for an object at rest when a scene needs to feel alive without attracting the user's attention.

Idle drift is intentionally much smaller than travel motion. It should be subtle, optional, and disabled or reduced when the product's reduced-motion policy requires it.

## Motion Semantics

The exports describe a semantic model rather than a collection of arbitrary numbers.

```mermaid
flowchart TD
    State["UI State Change"] --> Decision{{"What kind of change?"}}
    Decision -->|"Arrives"| Enter["Enter: 450 ms, enter easing"]
    Decision -->|"Leaves"| Exit["Exit: 220 ms, exit easing"]
    Decision -->|"Replaces content"| Swap["Swap: 160 ms"]
    Decision -->|"Travels a short distance"| Short["Move Short: 600 ms, move easing"]
    Decision -->|"Travels across a page"| Long["Move Long: 1200 ms, move easing"]
    Decision -->|"Group arrives in sequence"| Wave["Add 90 ms stagger"]
    Decision -->|"Scene is otherwise still"| Drift["Optional 4 px idle drift"]
```

### Enter

Use the `enter` easing and `enter` duration when an element becomes present or visible and needs to settle into its final position. The emphasized decelerate curve makes the final part of the movement feel controlled.

### Exit

Use the `exit` easing and `exit` duration when an element is removed or hidden. The exit is both faster and more accelerating than the entry, which keeps dismissed content from delaying the next task.

### Swap

Use `swap` when content in the same visual region changes. The duration is intentionally brief so the previous words can leave before replacement words appear without turning a text update into a long transition.

### Move

Use the `move` easing with either `moveShort` or `moveLong`. Choose the duration based on travel distance and context, not merely element size. Short movement should feel responsive, while a long path needs enough time to remain legible.

## Runtime Integration

The same easing vocabulary serves two runtime paths:

- **CSS:** the design-token stylesheet exposes corresponding `--ease-enter`, `--ease-exit`, and `--ease-move` values.
- **Script animation:** the Web Animations API needs easing values as strings, so it reads the JavaScript constants directly.

A parity test holds the JavaScript curves and stylesheet values equal. This prevents a CSS animation and a script animation that claim the same semantic transition from drifting apart over time.

```mermaid
flowchart LR
    MotionSource["MOTION_EASING and MOTION_DURATION_MS"] --> CssTokens["CSS Motion Tokens"]
    MotionSource --> Waapi["Web Animations API Values"]
    CssTokens --> CssAnimation["CSS Transition or Animation"]
    Waapi --> ScriptAnimation["Script Animation"]
    CssAnimation --> Parity["Parity Test"]
    ScriptAnimation --> Parity
    Parity --> Result["Equivalent Timing Contract"]
```

## Recommended Usage Pattern

Choose a semantic key first, then apply the matching easing and duration to a compositor-friendly property. Keep layout-affecting changes outside this motion contract.

```typescript
import {
  MOTION_DURATION_MS,
  MOTION_EASING,
} from '@flamingo-stack/openframe-frontend-core/utils/motion'

const animation = element.animate(
  [
    { opacity: 0, transform: 'translateY(8px)' },
    { opacity: 1, transform: 'translateY(0)' },
  ],
  {
    duration: MOTION_DURATION_MS.enter,
    easing: MOTION_EASING.enter,
    fill: 'both',
  },
)
```

This example demonstrates the intended relationship between the exports and the Web Animations API. The actual component should also follow its host application's reduced-motion behavior, lifecycle cleanup, and rendering conventions.

## Property Policy

The module's source documentation limits these motion values to properties that can remain on the compositor:

- `transform`
- `opacity`
- `stroke-dashoffset`
- `offset-distance`

Do not use the vocabulary to animate box size or layout position. Animating properties such as width, height, top, left, or other layout-dependent values can force repeated layout and undermine the smoothness that the vocabulary is designed to protect. If a visual effect requires layout changes, separate the layout update from the compositor animation and document the trade-off at the consuming component.

## Process Flow

The following process summarizes how a consumer should implement a new motion-enabled interaction.

```mermaid
flowchart TD
    Start["Identify Interaction"] --> Classify["Classify Semantic Motion"]
    Classify --> Select["Select Easing and Duration"]
    Select --> Property["Choose Compositor-Friendly Property"]
    Property --> Reduced["Apply Reduced-Motion Policy"]
    Reduced --> Runtime{{"CSS or Script?"}}
    Runtime -->|"CSS"| CssPath["Use Matching Design Token"]
    Runtime -->|"Script"| ScriptPath["Use Motion Export"]
    CssPath --> Verify["Verify Visual and Timing Parity"]
    ScriptPath --> Verify
    Verify --> Cleanup["Clean Up Animation Lifecycle"]
    Cleanup --> EndState["Interaction Complete"]
```

## Design Constraints

### No Bounce or Spring

The Motion module intentionally avoids bounce and spring behavior. These effects can compete with task-oriented content and make a state transition appear less predictable. New easing values should not be added merely to create more personality in an isolated component.

### One Source of JavaScript Values

Script animations should read the exported constants rather than copy cubic-bezier strings or duration numbers into component files. Centralization makes review easier and allows the parity test to protect the CSS and script contracts together.

### Semantic Selection Over Local Tuning

A consumer should select `enter`, `exit`, `swap`, `moveShort`, or `moveLong` based on what the transition means. If none of the existing semantics fit, the need should be evaluated as a design-system change rather than silently introducing a one-off value.

### Accessibility

Motion is visual enhancement, not a prerequisite for understanding the interface. Consumers should honor the application's reduced-motion behavior. In particular, optional idle drift and stagger should be reduced or removed when motion is restricted, while state changes and content order must remain clear without animation.

## Dependency And Integration Boundaries

Motion has no runtime dependency on components, hooks, stores, or transport layers. It is consumed by those layers as a stable value module. The module also does not determine when an animation starts, how an element is mounted, or how animation cancellation is handled.

```mermaid
flowchart LR
    DesignTokens["ODS Design Tokens"] --> Motion["Motion"]
    Motion --> Components["UI Components"]
    Motion --> Hooks["UI Hooks"]
    Motion --> ScriptConsumers["Script Animation Consumers"]
    Components --> Browser["Browser Compositor"]
    Hooks --> Browser
    ScriptConsumers --> Browser
```

This boundary keeps responsibilities clear:

- Motion defines **what timing values mean**.
- Components and hooks define **when an interaction occurs**.
- CSS and browser APIs define **how the animation is rendered**.
- Accessibility policy defines **whether and how much motion is presented**.

## Maintenance Guidance

When changing a value:

1. Confirm that the semantic meaning still matches every consumer.
2. Update the corresponding CSS design token if the curve changes.
3. Preserve the parity test between JavaScript and CSS values.
4. Recheck entry and exit relationships, especially the faster exit behavior.
5. Review reduced-motion behavior for stagger and idle drift.
6. Prefer a deliberate design-system change over a local duplicate constant.

The source implementation and its comments are the authoritative reference for the exported values and their intended animation properties.
