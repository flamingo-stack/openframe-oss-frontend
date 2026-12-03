# Utils Motion

The Utils Motion module defines the shared motion vocabulary for OpenFrame frontend applications. It provides semantic easing curves, standard durations, group staggering, and a small idle drift value for calm, consistent interface animation.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The verified source is [openframe-frontend-core/src/utils/motion.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/motion.ts).

## Purpose and Scope

Utils Motion is a constants-only design boundary between animation consumers and the product motion system. It does not render UI, schedule animations, or mutate DOM state. Instead, visual components and animation orchestration can select a semantic motion intent and use the matching value.

The source documentation describes a deliberate policy:

- Motion uses emphasized curves inspired by Material 3.
- Exits are faster than entries.
- Motion does not use bounce or spring behavior.
- Animations should be limited to compositor-friendly properties such as `transform`, `opacity`, `stroke-dashoffset`, and `offset-distance`.
- JavaScript values mirror the CSS variables `--ease-enter`, `--ease-exit`, and `--ease-move`; a test keeps the two representations equal.

```mermaid
flowchart LR
    Consumers["UI Components and Animation Orchestration"] --> Vocabulary["Utils Motion Vocabulary"]
    Vocabulary --> Script["Web Animations API Values"]
    Vocabulary --> CSS["CSS Motion Tokens"]
    Script --> Properties["Compositor-Friendly Properties"]
    CSS --> Properties
```

## Exported API

### `MOTION_EASING`

`MOTION_EASING` is an immutable object containing the three supported easing strings. The `MotionEasing` type is derived from its keys, so valid semantic names are `enter`, `exit`, and `move`.

| Key | Value | Intended Use |
| --- | --- | --- |
| `enter` | `cubic-bezier(0.05, 0.7, 0.1, 1)` | Something arrives and settles into place; emphasized deceleration. |
| `exit` | `cubic-bezier(0.3, 0, 0.8, 0.15)` | Something leaves quickly; emphasized acceleration. |
| `move` | `cubic-bezier(0.2, 0, 0, 1)` | Something travels or changes state in place. |

### `MotionEasing`

`MotionEasing` is the key union derived from `MOTION_EASING`. Consumers should use this type when accepting an easing name rather than accepting arbitrary strings.

```typescript
import { MOTION_EASING, type MotionEasing } from '@flamingo-stack/openframe-frontend-core'

const easingName: MotionEasing = 'enter'
const easing = MOTION_EASING[easingName]
```

### `MOTION_DURATION_MS`

`MOTION_DURATION_MS` is an immutable collection of standard durations, expressed in milliseconds.

| Key | Duration | Intended Use |
| --- | ---: | --- |
| `enter` | `450` | An entry transition. |
| `exit` | `220` | An exit transition, intentionally faster than an entry. |
| `swap` | `160` | The old content of a box leaves before replacement content arrives. |
| `moveShort` | `600` | The shortest travel distance. |
| `moveLong` | `1200` | The longest travel distance, such as a path across a page. |

### `MOTION_STAGGER_MS`

`MOTION_STAGGER_MS` is `90` milliseconds. It is the interval between members of a group entering one after another, creating a wave across several visual elements.

### `MOTION_IDLE_DRIFT_PX`

`MOTION_IDLE_DRIFT_PX` is `4` pixels. It bounds subtle movement for an idle element so a still scene can feel alive without drawing unnecessary attention.

The module tree lists `MOTION_EASING` and `MOTION_DURATION_MS` as the core components. The supplied source also exports `MOTION_STAGGER_MS` and `MOTION_IDLE_DRIFT_PX`; both are documented here because they are present in the verified source file.

## Motion Vocabulary

The constants separate *why* an element moves from the implementation that performs the animation:

```mermaid
flowchart TD
    Intent["Semantic Motion Intent"] --> Decision{"What Is Happening?"}
    Decision -->|"Arriving"| Enter["enter easing and 450 ms"]
    Decision -->|"Leaving"| Exit["exit easing and 220 ms"]
    Decision -->|"Replacing Content"| Swap["swap duration of 160 ms"]
    Decision -->|"Traveling"| Travel["move easing"]
    Travel --> Short["moveShort: 600 ms"]
    Travel --> Long["moveLong: 1200 ms"]
    Decision -->|"Group Arrival"| Stagger["90 ms stagger interval"]
    Decision -->|"Idle Atmosphere"| Drift["4 px maximum drift"]
```

This vocabulary discourages each component from inventing a separate curve or timing. It also makes motion intent reviewable: an entry should use the entry curve and timing, while a departure should use the faster exit pair.

## Runtime Flow

The module is consumed in two parallel runtime paths. Script animation code reads easing strings and numeric durations directly. CSS animation code uses the corresponding stylesheet tokens. Both paths should produce the same motion language.

```mermaid
sequenceDiagram
    participant Component as UI Component
    participant Utils as Utils Motion
    participant Runtime as Animation Runtime
    participant Styles as CSS Motion Tokens
    Component->>Utils: Select semantic easing and duration
    Utils-->>Component: Return string and milliseconds
    Component->>Runtime: Animate compositor-friendly property
    Component->>Styles: Use matching CSS token when CSS drives motion
    Styles-->>Runtime: Apply equivalent curve
    Runtime-->>Component: Complete entry, exit, swap, or travel
```

## Usage Guidance

### Choose Semantic Values

Prefer the semantic names over copying raw cubic-bezier strings or numbers into a component. This keeps behavior aligned with the shared vocabulary and allows future tuning in one place.

```typescript
const animation = element.animate(
  { opacity: [0, 1], transform: ['translateY(4px)', 'translateY(0)'] },
  {
    duration: MOTION_DURATION_MS.enter,
    easing: MOTION_EASING.enter,
    fill: 'both',
  },
)
```

### Keep Animated Properties Compositor-Friendly

Use the motion constants with `transform`, `opacity`, `stroke-dashoffset`, or `offset-distance` where possible. Avoid using this vocabulary to animate layout dimensions or box placement, because those changes can force layout work and undermine the module's performance goal.

### Keep Entries and Exits Asymmetric

The `enter` duration is `450` milliseconds and the `exit` duration is `220` milliseconds. This asymmetry is intentional: incoming content settles visibly, while outgoing content clears quickly. Do not swap these values merely to make transitions symmetrical.

### Use Stagger for Groups

For a sequence of related elements, use `MOTION_STAGGER_MS` as the interval between starts rather than inventing a per-component delay. The stagger value should complement, not replace, the individual entry duration.

### Respect Reduced-Motion Policy

Utils Motion supplies the normal motion vocabulary but does not itself detect user preferences or disable animation. A consuming component or motion orchestration layer remains responsible for honoring the application's reduced-motion behavior.

## Dependency and Integration Boundaries

The module has no runtime service, network, storage, or data-model dependency. Its important integration boundary is the design-token layer: JavaScript easing strings are intentionally kept equal to the CSS easing variables named in the source documentation.

```mermaid
flowchart TD
    Motion["Utils Motion"] --> Curves["MOTION_EASING"]
    Motion --> Timings["MOTION_DURATION_MS"]
    Motion --> Group["MOTION_STAGGER_MS"]
    Motion --> Idle["MOTION_IDLE_DRIFT_PX"]
    Curves --> CssCheck["CSS and JavaScript Equality Test"]
    CssTokens["ods-design-tokens.css"] --> CssCheck
    CssCheck --> Consistent["Consistent Motion Vocabulary"]
```

The broader repository consumes the OpenFrame OSS Library at the pinned preview artifact version recorded for this repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. Utils Motion therefore belongs to the upstream library's public frontend-core surface rather than to application-local implementation code.

## Testing and Maintenance Considerations

When changing a curve or timing:

1. Check all consumers that depend on the semantic meaning of the affected key.
2. Keep the JavaScript easing string synchronized with the matching CSS token.
3. Preserve the millisecond unit of duration constants.
4. Recheck entry and exit asymmetry, especially when changing `enter` or `exit`.
5. Verify that animated properties remain compositor-friendly.
6. Revisit reduced-motion behavior in consuming components; it is outside this constants module.

The source explicitly states that a test verifies equality between the JavaScript easing values and the CSS variables. That synchronization check is the primary maintenance invariant for this module.

## Summary

Utils Motion is the canonical, low-level motion vocabulary for OpenFrame frontend code. It provides three semantic easing curves, five standard durations, a `90` millisecond group stagger, and a `4` pixel idle drift bound. Its design favors calm, non-bouncy transitions and keeps CSS and Web Animations API consumers aligned without coupling the constants to a particular UI component or animation engine.
