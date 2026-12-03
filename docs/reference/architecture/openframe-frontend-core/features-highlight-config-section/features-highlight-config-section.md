# Features Highlight Config Section

The Features Highlight Config Section module provides a shared configuration surface for highlight-video generation. It renders a compact, styled duration selector and reports the selected duration to its parent through a controlled component contract.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library and is used by applications in this repository through the shared frontend component package.

## Purpose and Scope

The Features Highlight Config Section module standardizes the configuration step for highlight videos used by multiple content workflows, including Customer Interview and Product Release experiences.

Its responsibilities are intentionally narrow:

- Present a target-duration field in a consistent card-like section.
- Offer the supported duration choices of one through five minutes.
- Mark three minutes as the recommended choice.
- Convert the selected option from the select control into a numeric value.
- Notify the owning form or workflow when the duration changes.
- Disable the selector when the surrounding workflow is unavailable or read-only.

The component does not generate video, persist configuration, validate server-side constraints, or provide a subtitle-burning control. Highlight captions are generated automatically as a selectable text track by the surrounding highlight-video workflow.

## Module Architecture

The module is a presentational, controlled React component. State ownership remains with the caller, while the component owns the layout and duration-selection interaction.

```mermaid
flowchart TD
    Consumer["Customer Interview or Product Release workflow"] --> Section["HighlightConfigSection"]
    Section --> Field["Field form primitive"]
    Field --> Select["Select control"]
    Select --> Options["Duration options"]
    Select --> Callback["onTargetDurationChange callback"]
    Callback --> Consumer
```

### Component Inventory

| Component | Role |
| --- | --- |
| `HighlightConfigSection` | Renders the configuration section and adapts select events into numeric duration updates. |
| `HighlightConfigSectionProps` | Defines the controlled input and callback contract for the component. |

The component also composes the shared `Field` and `Select` primitives. These primitives provide the form-label relationship, trigger behavior, option list, and disabled-state handling; the module does not reimplement those concerns.

## Source and Ownership

The implementation lives in the OpenFrame frontend core library rather than in this application repository:

- [Highlight Config Section source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/highlight-config-section.tsx)
- Package: `@flamingo-stack/openframe-frontend-core`
- Source module: `src/components/features/highlight-config-section.tsx`
- Runtime host noted by the source metadata: `apps/web`

Changes to rendering, supported durations, or the props contract should therefore be made in the library and then consumed through the repository's pinned library dependency.

## Props Contract

`HighlightConfigSectionProps` contains four inputs.

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `targetDurationSeconds` | `number` | Yes | Current selected duration, expressed in seconds. The value is converted to a string for the select control. |
| `onTargetDurationChange` | `(seconds: number) => void` | Yes | Called after a duration option is selected. The callback receives a parsed integer in seconds. |
| `disabled` | `boolean` | No | Disables the select control when `true`. Defaults to `false`. |
| `className` | `string` | No | Appended to the section's base class list for caller-provided styling. Defaults to an empty string. |

The component is controlled: it does not maintain an internal duration state. After a selection, the parent must update `targetDurationSeconds` for the rendered value to reflect the new selection.

## Duration Options

The select presents the following fixed values:

| Stored value | Visible label | Notes |
| ---: | --- | --- |
| `60` | 1 minute | Supported minimum option. |
| `120` | 2 minutes | Supported option. |
| `180` | 3 minutes (Recommended) | Recommended default or workflow choice. |
| `240` | 4 minutes | Supported option. |
| `300` | 5 minutes | Supported maximum option. |

The values are represented as strings inside the select because select controls exchange option values as strings. The `onValueChange` handler converts the selected value with `parseInt` before invoking the parent callback.

## Rendering and Styling

The root element is a bordered card with spacing and padding. Its base presentation uses the following design tokens and layout characteristics:

- Vertical spacing between section content: `space-y-3`.
- Rounded card surface: `rounded-lg`.
- Border token: `border-ods-border`.
- Card background token: `bg-ods-card`.
- Internal padding: `p-4`.
- Horizontal field layout using `flex`, `items-center`, and `gap-4`.
- Flexible field column using `flex-1`.
- Select trigger background token: `bg-ods-bg`.
- Select option panel background token: `bg-ods-card`.

The supplied `className` is appended to the root classes. Callers can use it to add contextual styling, but should avoid overriding the form semantics or changing the duration values outside the component contract.

## Interaction Flow

```mermaid
sequenceDiagram
    participant Parent as Workflow owner
    participant Section as HighlightConfigSection
    participant Select as Select control
    Parent->>Section: Provide targetDurationSeconds
    Section->>Select: Render matching string value
    Parent->>Select: Choose duration option
    Select->>Section: Emit selected string value
    Section->>Section: Parse value as integer seconds
    Section-->>Parent: Call onTargetDurationChange(seconds)
    Parent->>Section: Re-render with updated duration
```

The interaction has no asynchronous work. Selection is synchronous from the component's perspective, and persistence or generation begins only if the parent callback initiates it.

## Accessibility and Form Semantics

The duration selector is rendered through the shared `Field` primitive rather than a manually positioned label. The field render callback supplies an identifier to `SelectTrigger`, preserving the relationship between the visible `Target Duration` label and the control.

The component also delegates keyboard interaction, option presentation, focus management, and disabled behavior to the shared `Select` primitives. Consumers should preserve this composition instead of replacing the control with an unlabelled native or custom element.

When `disabled` is true, the select is unavailable for interaction. The section itself remains visible, allowing users to understand the current configuration while the owning workflow is loading, locked, or otherwise read-only.

## Data and State Boundaries

The module has no data-fetching or persistence boundary of its own.

```mermaid
flowchart LR
    Input["Parent duration state"] --> Props["targetDurationSeconds prop"]
    Props --> Render["Select rendered value"]
    User["User selection"] --> Parse["Parse string to integer"]
    Parse --> Event["onTargetDurationChange(seconds)"]
    Event --> Input
    Disabled["disabled prop"] --> Control["Select interaction state"]
```

This boundary means that the parent is responsible for:

- Choosing the initial duration.
- Updating state in response to `onTargetDurationChange`.
- Persisting the configuration, if required.
- Starting or coordinating highlight generation.
- Handling errors, loading states, authorization, and server responses.

## Integration Guidance

Use the component where a highlight-video workflow needs a consistent target-duration control. A parent should pass a numeric duration and update that value in the callback.

```tsx
<HighlightConfigSection
  targetDurationSeconds={targetDurationSeconds}
  onTargetDurationChange={setTargetDurationSeconds}
  disabled={isGenerating}
/>
```

The example assumes the parent has already defined `targetDurationSeconds`, `setTargetDurationSeconds`, and `isGenerating`. The module itself does not require a particular state-management library.

For a form that persists configuration, the recommended sequence is:

1. Initialize the parent state with one of the supported duration values.
2. Render `HighlightConfigSection` with that value.
3. Update parent state from `onTargetDurationChange`.
4. Persist the updated value using the surrounding workflow's API or form mechanism.
5. Set `disabled` while a save or generation operation should prevent additional changes.
6. Re-enable the section after the operation completes or fails, according to the parent workflow's state model.

## Validation and Error Handling

The component currently exposes a fixed option list, so normal user interaction can only produce one of the five listed values. It does not perform explicit range validation or display an error state.

Parents that hydrate `targetDurationSeconds` from external data should normalize or validate that value before rendering. If an unsupported value is supplied, the select may not display a matching option. The parent should also handle failures from any persistence or generation operation because the component only emits the local selection event.

## Loading and Disabled Behavior

There is no internal loading state. The parent can represent a temporarily unavailable workflow by passing `disabled={true}`. This keeps the selected value visible while preventing changes.

A parent may also choose to disable the section during:

- Highlight generation.
- Configuration persistence.
- Entity changes that make the current configuration stale.
- Permission or access checks.
- Initialization while the owning form is not ready.

## Testing Considerations

Tests for consumers of this module should verify the controlled contract rather than internal implementation details.

Recommended coverage includes:

- The `Target Duration` field is rendered.
- The current numeric duration is mapped to the corresponding select value.
- Selecting each supported option invokes `onTargetDurationChange` with a number, not a string.
- The three-minute option is visibly marked as recommended.
- `disabled={true}` prevents selection changes.
- A supplied `className` is applied to the section root.
- The field control remains associated with its label through the shared field identifier.
- Parent state changes cause the selected value to update on re-render.

The component has no network calls, timers, subscriptions, generated media, or internal state transitions that require isolated asynchronous tests.

## Operational Notes

- The module is a shared library component, so changes affect every consuming highlight workflow.
- Duration values are expressed in seconds at the module boundary.
- Select values are strings internally and are parsed before being emitted.
- Captions are selectable text tracks in the broader highlight-video flow; this component does not expose subtitle burning.
- Any change to the supported duration set should be coordinated with the parent workflow and the backend or generation service that consumes the duration.

## Summary

Features Highlight Config Section is a small, reusable configuration boundary for highlight-video duration. It combines the shared field and select primitives into a consistent card layout, exposes a controlled numeric-seconds API, and leaves persistence and video generation to the workflow that owns it. This separation keeps the component reusable across Customer Interview and Product Release flows while preserving consistent form semantics and design tokens.
