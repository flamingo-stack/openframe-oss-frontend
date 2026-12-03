# Features Approval Level

The Features Approval Level module provides the shared presentation and interaction model for approval guardrails in OpenFrame. It converts an `ApprovalLevel` value into consistent wording, iconography, semantic color, accessibility text, and loading behavior.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` package and is consumed at runtime by this repository's `apps/web` application. Its primary public surface is `ApprovalLevelView`; `APPROVAL_LEVEL_META` is the shared metadata registry used to keep editable and read-only presentations aligned.

## Purpose And Scope

The module addresses three UI needs:

- Displaying the current approval policy as a compact, read-only value.
- Allowing a user to select one of four approval levels through a compact segmented control.
- Preserving the same labels, hints, icons, colors, and layout proportions while the value is loading.

It is a presentation component, not a policy engine. It does not persist changes, call an API, evaluate permissions, or decide whether an operation is safe. A parent owns the `value`, chooses whether the view is editable, and receives a proposed new level through `onChange`.

## Module Architecture

The module has one implementation file and a small set of supporting shared UI primitives. The implementation file defines the approval-level vocabulary and composes the shared selector and loading components.

```mermaid
flowchart TD
    Registry["APPROVAL_LEVEL_META and APPROVAL_LEVELS"] --> View["ApprovalLevelView"]
    View --> ReadOnly["Read-Only Presentation"]
    View --> Editable["Editable Presentation"]
    View --> Loading["Approval-Level Skeleton"]
    Editable --> Selector["TabSelector"]
    Loading --> Skeleton["UnifiedSkeleton and TextHold"]
    View --> Tooltip["TouchFriendlyTooltip"]
```

### Runtime Ownership

The source file belongs to the `openframe-oss-lib` repository and is published as part of `@flamingo-stack/openframe-frontend-core`. The frontend application consumes the published package rather than reimplementing the component locally.

- **Source implementation:** [approval-level.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/approval-level.tsx)
- **Consumed package:** `@flamingo-stack/openframe-frontend-core`
- **Pinned package reference:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- **Application surface:** `apps/web` in OpenFrame OSS Frontend

## Approval-Level Model

`APPROVAL_LEVELS` defines the ordering from the least restrictive behavior to the most restrictive behavior:

| Value | Display Label | Meaning | Semantic Tone |
| --- | --- | --- | --- |
| `ALLOW` | Allow | Runs on its own and provides a summary afterward. | `text-ods-success` |
| `ASK_USER` | Ask User | Asks the person at the computer before running. | `text-ods-warning` |
| `ASK_TECHNICIAN` | Ask Technician | Requires technician approval before anything runs. | `text-ods-warning` |
| `DENY` | Restrict | Never runs. | `text-ods-error` |

The `ApprovalLevelMeta` interface gives each level a stable display contract:

- `label` is the human-readable name used throughout the component.
- `hint` is the one-line explanation used by the read-only tooltip.
- `Icon` is the level-specific icon component.
- `toneClassName` is the semantic text-color class used when the level is in force.

The registry is the single source of truth for both display modes. This prevents the editable selector and the read-only value from drifting in wording or visual meaning.

## Public Components And Types

### `ApprovalLevelMeta`

`ApprovalLevelMeta` describes the presentation metadata for one approval level. It is exported so consumers can understand the shape of the registry, although the standard integration should read from `APPROVAL_LEVEL_META` rather than constructing a second registry.

### `APPROVAL_LEVEL_META`

`APPROVAL_LEVEL_META` maps every `ApprovalLevel` to its label, hint, icon, and semantic tone. The map is used by both `ApprovalLevelView` and the selector-item builder.

### `ApprovalLevelViewProps`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | `ApprovalLevel` | Required | The level currently in force. |
| `editable` | `boolean` | Derived | Explicitly controls whether the four-level selector is shown. |
| `onChange` | `(level: ApprovalLevel) => void` | Optional | Receives a newly selected level when editing is enabled. |
| `disabled` | `boolean` | `false` | Disables the editable selector for locked rules. |
| `showLabel` | `boolean` | `true` | Shows the level name in the row. When false, accessible text and tooltip behavior preserve the name. |
| `aria-labelledby` | `string` | Optional | Identifies the rule label that names the editable group. |
| `loading` | `boolean` | `false` | Forces the component to render its approval-level skeleton. |
| `className` | `string` | Optional | Adds classes to the outer presentation row. |

The component derives editability as `editable ?? onChange !== undefined`. Therefore, supplying `onChange` enables editing by default unless the caller explicitly sets `editable` to `false`.

## Read-Only Presentation

When the component is not editable, it renders a compact inline row containing:

1. The current level's icon.
2. The current level's label when `showLabel` is true.
3. A screen-reader-only label when `showLabel` is false.
4. A touch-friendly tooltip when the visible label is omitted.

The icon uses a nominal 24-pixel size. CSS adjusts the icon box to 16 pixels on a phone-sized layout and 24 pixels from the `content-md` breakpoint onward. The current level's semantic tone is applied to the icon, while the label uses the primary text treatment.

```mermaid
flowchart LR
    Value["ApprovalLevel value"] --> Meta["APPROVAL_LEVEL_META[value]"]
    Meta --> Icon["Current icon and semantic tone"]
    Meta --> Label["Current label"]
    Meta --> Hint["Current hint"]
    Icon --> Row["Read-only row"]
    Label --> Row
    Hint --> Tooltip["Tooltip when label is hidden"]
```

When `showLabel` is false, the visible icon is wrapped by `TouchFriendlyTooltip` with content in the form `Label: Hint`. The component also emits the label to assistive technology through a screen-reader-only span.

## Editable Presentation

When editing is enabled, the component renders a compact row containing:

- The current level name, in the current level's semantic tone, when `showLabel` is true.
- A `TabSelector` configured as a compact, secondary segmented control.
- Four icon-only selector items, in `APPROVAL_LEVELS` order.

The active level uses the primary text color in the strip. Other levels use the secondary text color. Each item has the corresponding level label as its accessible name, even though the visual selector displays icons only.

```mermaid
sequenceDiagram
    participant Parent as Parent component
    participant View as ApprovalLevelView
    participant Selector as TabSelector
    Parent->>View: Render value and edit props
    View->>View: Build four ordered selector items
    View->>Selector: Pass value, items, disabled, and callback
    Parent->>Selector: Select a different level
    Selector->>View: onValueChange(next)
    View->>View: Ignore next when it equals value
    View->>Parent: onChange(next) when the value changed
```

The component wraps the selector in a group with `aria-labelledby` when the caller supplies that prop. This allows a surrounding rule label to name the set of choices. The selector itself remains a single-choice control through its `value` and `onValueChange` props.

### Disabled Behavior

`disabled` affects the editable selector only. The `TabSelector` receives the flag and disables all four choices, while the row remains visible. This supports locked or inherited rules without replacing the current value with a different visual state.

### Same-Value Selection

The change handler compares the selected item with the current `value`. If the user selects the already-active item, `onChange` is not called. This prevents redundant parent updates and avoids treating a no-op selection as a policy change.

## Loading Behavior

Loading is controlled by two sources:

- The component's explicit `loading` prop.
- The ambient `useLoadingScope()` value.

Either source causes `ApprovalLevelView` to return `ApprovalLevelSkeleton` before reading the current metadata for normal rendering. This means a page-level loading scope can temporarily replace the value without requiring every parent to coordinate a separate loading prop.

```mermaid
flowchart TD
    Start["Render ApprovalLevelView"] --> Explicit{"loading is true?"}
    Explicit -->|"Yes"| Skeleton["Render ApprovalLevelSkeleton"]
    Explicit -->|"No"| Scope{"Loading scope is active?"}
    Scope -->|"Yes"| Skeleton
    Scope -->|"No"| EditableCheck{"Can edit?"}
    EditableCheck -->|"No"| ReadOnly["Render read-only row"]
    EditableCheck -->|"Yes"| Editable["Render editable selector"]
```

### Read-Only Skeleton

The read-only skeleton preserves the row's layout by rendering:

- A 24-pixel `UnifiedSkeleton` icon bar inside the same responsive icon box.
- A `TextHold` bar containing the longest approval label when `showLabel` is true.

Using the longest label gives the loading state a stable width that does not jump when the real label arrives.

### Editable Skeleton

The editable skeleton preserves the name-and-selector layout by rendering:

- A `TextHold` bar sized by the longest approval label when the label is shown.
- A disabled `TabSelector` with an empty value.
- The same four level icons, all rendered in their secondary tone.

The editable skeleton is marked `aria-hidden` and `inert`, so loading controls cannot be selected or announced as interactive choices.

## Data And Interaction Flow

The module does not own approval state. The parent supplies the current value and decides what to do with a proposed change. The normal flow is:

```mermaid
flowchart TD
    Source["Parent-owned approval state"] --> Props["ApprovalLevelView props"]
    Props --> Resolve["Resolve metadata and edit mode"]
    Resolve --> Display["Render current level"]
    Resolve --> Choices["Build ordered choices"]
    Choices --> Select["User selects a level"]
    Select --> Compare{"Selection differs from value?"}
    Compare -->|"No"| Stable["Keep current state"]
    Compare -->|"Yes"| Callback["Call onChange(next)"]
    Callback --> Parent["Parent validates or persists change"]
    Parent --> Source
```

The final validation, persistence, authorization, and error handling steps are outside this module. Consumers should treat `onChange` as a request to update parent state, not as confirmation that the backend accepted a policy change.

## Dependency Roles

| Dependency | Role In This Module |
| --- | --- |
| `ApprovalLevel` from the permissions types | Defines the domain value used by the registry and view. |
| `cn` | Merges conditional class names for responsive and state-specific styling. |
| Generated security and status icons | Communicate the meaning of each approval level. |
| `UnifiedSkeleton` | Draws the fixed-size read-only loading bar. |
| `TextHold` | Preserves label width while hiding loading text. |
| `useLoadingScope` | Connects the view to ambient page or region loading state. |
| `TabSelector` | Provides the compact, single-choice editable control. |
| `TouchFriendlyTooltip` | Exposes the label and hint when the read-only label is hidden. |

These dependencies are presentation and state-boundary primitives. None of them supplies persistence or approval-policy evaluation.

## Accessibility And Responsive Design

The component includes several accessibility safeguards:

- Read-only icons are marked `aria-hidden` because the surrounding row or tooltip supplies the meaning.
- Hidden read-only labels remain available through a screen-reader-only span.
- Hidden-label read-only icons expose both the label and hint through a touch-friendly tooltip.
- Editable selector items use the level label as their accessible name.
- The editable selector is grouped with `role="group"` and can be named through `aria-labelledby`.
- Loading placeholders are inert and hidden from assistive technology.
- Disabled editing remains visibly represented while preventing selection.

The layout uses content-aware responsive classes rather than duplicating the component. On small screens, the editable label is ordered after the selector; at the `content-md` breakpoint, it appears before the selector. Icon boxes and gaps also grow at that breakpoint to match the intended desktop density.

## Integration Guidance

Use `ApprovalLevelView` when a screen needs to show or edit an approval guardrail. A typical integration should:

1. Read the approval level from the screen's existing policy or rule model.
2. Pass that value as `value`.
3. Omit `editable` for a read-only display, or provide `onChange` for an editable display.
4. Set `disabled` when the rule is locked or inherited.
5. Supply `aria-labelledby` when the selector is associated with a visible rule name outside the component.
6. Use `loading` only when the parent cannot express the loading state through its existing loading scope.

Do not duplicate `APPROVAL_LEVEL_META` in a consuming screen. Duplicated labels, hints, icons, or colors can make the same policy appear to mean different things in different surfaces.

## Failure And Edge Cases

- **Unknown `value`:** The component expects a valid `ApprovalLevel` and indexes `APPROVAL_LEVEL_META` directly. Invalid values are outside the component's contract and should be rejected or normalized by the caller.
- **Missing `onChange` with `editable: true`:** The selector can be displayed, but the optional callback is not invoked. Consumers should provide `onChange` whenever editing is intended.
- **`editable: false` with `onChange`:** Explicit `editable` takes precedence, so the component remains read-only.
- **`showLabel: false`:** The component remains usable through accessible names and tooltip content; the visible row intentionally contains icons only.
- **Loading with an invalid value:** The loading branch returns before metadata lookup, so the skeleton can render while the value is not yet available or is being replaced.

## Source And Maintenance Notes

The implementation and its inline design rationale are maintained in the shared library source file:

[Open the Features Approval Level source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/approval-level.tsx)

When changing this module, keep the registry, selector ordering, read-only presentation, editable presentation, and skeleton geometry synchronized. Changes to labels or hints should be reviewed as user-facing policy language because the same metadata is used for visible text, accessible names, and tooltips.
