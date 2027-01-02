# Security Story Fix Result

The Security Story Fix Result module renders the outcome of a security-story fix example as a compact status badge. It translates the domain result into user-facing copy and a visual color scheme, while showing a loading placeholder when the example has not been supplied yet.

The implementation belongs to the reusable `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by OpenFrame applications, including this repository's web application.

## Purpose

Security stories can include example fix conversations whose outcomes are represented by the `SecurityStoryFixExample.result` field. The Security Story Fix Result module provides one consistent presentation for those outcomes:

- `fixed` becomes **Fixed** with a success appearance.
- `not_affected` becomes **Not affected** with the default appearance.
- `scheduled` becomes **Scheduled** with a warning appearance.
- An absent example produces a loading badge instead of an outcome label.

The module is intentionally presentation-focused. It does not fetch data, change the result, interpret the conversation, or own the surrounding fix-example layout.

## Source And Ownership

The component is defined in the OpenFrame OSS Library:

[Security Story Fix Result source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-fix-result.tsx)

Its direct collaborators are:

- `SecurityStoryFixExample` from the security-story types, which supplies the result domain value.
- `FIX_EXAMPLE_RESULTS` from security-story copy, which supplies the label and color scheme for each supported result.
- `StatusBadge` from the shared UI components, which renders the final badge or loading state.

## Architecture Overview

```mermaid
flowchart LR
    FixExample["Security Story Fix Example"] --> ResultProp["result property"]
    ResultProp --> FixResult["Security Story Fix Result"]
    CopyMap["FIX_EXAMPLE_RESULTS"] --> FixResult
    FixResult --> Badge["Status Badge"]
    Badge --> User["Rendered Outcome"]
```

The component sits between typed security-story data and the generic badge primitive. This keeps domain-specific wording and color decisions in the security-story copy map while allowing the UI primitive to remain reusable.

## Component Contract

### Input

`SecurityStoryFixResult` accepts one object prop:

```typescript
interface SecurityStoryFixResultProps {
  example?: Pick<SecurityStoryFixExample, 'result'>;
}
```

The prop is optional. When present, only the `result` field is required by this component. The rest of `SecurityStoryFixExample`, including the conversation, company information, approval details, and duration, remains owned by the surrounding security-story feature.

### Output

The component returns a `StatusBadge` in both branches:

| Input | Badge text | Color scheme | Layout behavior |
| --- | --- | --- | --- |
| No `example` | Empty | Loading | Fixed width via `w-24` |
| `fixed` | `Fixed` | `success` | Does not shrink |
| `not_affected` | `Not affected` | `default` | Does not shrink |
| `scheduled` | `Scheduled` | `warning` | Does not shrink |

The result labels and schemes are not hard-coded in the rendering branch. They are read from `FIX_EXAMPLE_RESULTS`, which centralizes the security-story outcome vocabulary.

## Rendering Flow

```mermaid
flowchart TD
    Start["Receive optional example"] --> HasExample{{"Example available?"}}
    HasExample -->|"No"| Loading["Render empty loading Status Badge"]
    HasExample -->|"Yes"| ReadResult["Read example.result"]
    ReadResult --> Lookup["Look up FIX_EXAMPLE_RESULTS"]
    Lookup --> Extract["Extract label and color scheme"]
    Extract --> Render["Render labeled Status Badge"]
```

The component performs a simple synchronous transformation:

1. Check whether `example` exists.
2. If it does not exist, return a loading badge with an empty label.
3. If it exists, use its `result` as the key into `FIX_EXAMPLE_RESULTS`.
4. Pass the mapped `label` and `colorScheme` to `StatusBadge`.
5. Apply the appropriate sizing class for the loading or loaded state.

## Result Mapping

`FIX_EXAMPLE_RESULTS` defines the supported result-to-presentation contract:

```typescript
const FIX_EXAMPLE_RESULTS = {
  fixed: { label: 'Fixed', colorScheme: 'success' },
  not_affected: { label: 'Not affected', colorScheme: 'default' },
  scheduled: { label: 'Scheduled', colorScheme: 'warning' },
};
```

The domain value and presentation value have different responsibilities:

- `result` is the stable typed value used by security-story data.
- `label` is the human-readable copy shown to the user.
- `colorScheme` communicates the broad visual meaning through the shared badge system.

If a new result is added to `DemoConversationResult`, the copy map must be updated before this component can render it safely. The component assumes that every valid result has a corresponding entry in `FIX_EXAMPLE_RESULTS`.

## Loading And Layout Behavior

When `example` is absent, the component renders an empty `StatusBadge` with loading enabled and the `w-24` class. This provides a reserved-width placeholder while the parent feature is still resolving or assembling the example data.

When an example is available, the component renders the mapped label and applies `shrink-0`. The badge therefore preserves its intrinsic width rather than collapsing when it is placed in a constrained row, such as a fix-example header or metadata line.

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Resolved
    Resolved --> Fixed
    Resolved --> NotAffected
    Resolved --> Scheduled
    Fixed --> [*]
    NotAffected --> [*]
    Scheduled --> [*]
```

The loading state is a rendering state, not a security-story result. It should not be interpreted as `scheduled`, `not_affected`, or any other business outcome.

## Component Interaction

```mermaid
sequenceDiagram
    participant Parent as Security Story Parent
    participant Result as Security Story Fix Result
    participant Map as Result Copy Map
    participant Badge as Status Badge
    Parent->>Result: Pass optional example
    alt example is absent
        Result->>Badge: Render empty loading badge
        Badge-->>Parent: Display reserved placeholder
    else example is present
        Result->>Map: Read result mapping
        Map-->>Result: Return label and color scheme
        Result->>Badge: Render mapped status
        Badge-->>Parent: Display outcome badge
    end
```

The module has no asynchronous boundary and no side effects. Parent components remain responsible for data loading, error handling, retries, and the larger fix-example presentation.

## Relationship To The Security Story Feature

The module is one small part of the security-story fix experience. It complements, rather than replaces, the surrounding components that present fix examples, steps, actions, and conversation details. In the supplied module tree, it is grouped with the security-story fix-example and fix-page components.

A typical composition is conceptually:

```text
Security story fix view
  -> Fix example row or card
    -> Security Story Fix Result
      -> Status Badge
```

This arrangement lets the parent display additional context such as the company, approval participants, elapsed minutes, or conversation transcript without coupling those concerns to the outcome badge.

## Data And Dependency Boundaries

| Dependency | Responsibility | Used By This Module |
| --- | --- | --- |
| `SecurityStoryFixExample` | Defines the security-story example data contract | Narrows the input to `result` |
| `FIX_EXAMPLE_RESULTS` | Maps result values to copy and color schemes | Supplies display metadata |
| `StatusBadge` | Renders status and loading visuals | Produces the visible UI |

The component does not directly depend on networking, storage, routing, NATS, or conversation execution. Those concerns belong to the application and feature layers that produce the example.

## Operational Considerations

### Adding A New Outcome

When introducing a new security-story fix outcome:

1. Add the result to the shared `DemoConversationResult` type.
2. Add its user-facing label and color scheme to `FIX_EXAMPLE_RESULTS`.
3. Confirm that the shared `StatusBadge` supports the selected color scheme.
4. Verify the parent fix-example views pass the updated result through unchanged.
5. Test both the loaded badge and the absent-example loading state.

### Changing User-Facing Copy

Outcome labels should be changed in `FIX_EXAMPLE_RESULTS`, not in the component. This preserves a single source for security-story result terminology and avoids duplicating mappings across views.

### Handling Missing Mappings

The component relies on the type and copy map remaining synchronized. A missing map entry would make destructuring `label` and `colorScheme` unsafe at runtime. Changes to the result union should therefore be treated as a coordinated type-and-copy update.

## Testing Guidance

Tests for this module should cover the observable contract:

- No `example` renders a loading badge with an empty label and reserved width.
- `fixed` renders `Fixed` with the success scheme.
- `not_affected` renders `Not affected` with the default scheme.
- `scheduled` renders `Scheduled` with the warning scheme.
- A loaded badge receives the non-shrinking layout class.
- The component does not require unrelated `SecurityStoryFixExample` fields.

Testing should preferably assert user-visible text and status semantics rather than the internal lookup implementation. The copy map can be tested separately as the source of result metadata.

## Summary

Security Story Fix Result is a focused adapter between security-story fix-example data and the shared status-badge UI. It handles the loading placeholder, maps each supported result to centralized copy and color metadata, and keeps the outcome badge stable in compact layouts. Its small contract makes it suitable for reuse anywhere the security-story feature needs to show the final state of a fix example.
