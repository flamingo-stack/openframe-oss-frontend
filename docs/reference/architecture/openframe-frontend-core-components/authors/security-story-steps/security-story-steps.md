# Security Story Steps

The Security Story Steps module renders the ordered actions associated with a security story. Each action is presented with the person or role responsible for carrying it out. The component also preserves the final row layout while a story is loading by rendering a fixed set of skeleton rows.

The implementation is supplied by the OpenFrame Frontend Core library and is used by applications that consume that library. The source implementation is [`security-story-steps.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-steps.tsx).

## Purpose And Scope

Security Story Steps is a focused presentation component. It does not fetch story data, mutate the story, or perform navigation. Its responsibilities are to:

- Read the loading state from the shared loading scope.
- Select either the supplied story steps or four loading placeholders.
- Render each row in an ordered list.
- Display the step action as the primary line and the responsible party as secondary text.
- Provide numbered visual markers through the shared `StepNumber` component.
- Keep loading rows structurally consistent with loaded rows.

The component receives steps through the `SecurityStory['steps']` type, so its input remains aligned with the canonical security-story model rather than defining a second local step shape.

## Module Context

The module belongs to the shared security-story component family in the OpenFrame Frontend Core artifact. In a typical story detail composition, a parent security-story view supplies the already available `steps` collection, while shared loading infrastructure controls whether the collection is displayed or represented by placeholders.

```mermaid
flowchart LR
    StoryModel["Security Story Model"] -->|"steps"| StorySteps["StorySteps Component"]
    LoadingScope["Shared Loading Scope"] --> StorySteps
    StorySteps --> OrderedRows["Ordered Step Rows"]
    OrderedRows --> StepNumber["StepNumber"]
    OrderedRows --> Typography["Shared Typography"]
    OrderedRows --> Skeletons["Loading Skeletons"]
```

The component is intentionally independent of transport and page-level orchestration. Data acquisition, error handling, and the surrounding story layout remain responsibilities of callers and neighboring security-story modules.

## Component API

### `StorySteps`

```tsx
export function StorySteps({
  steps,
}: {
  steps: SecurityStory['steps'];
}): JSX.Element
```

| Input | Type | Description |
| --- | --- | --- |
| `steps` | `SecurityStory['steps']` | The ordered actions to display. Each loaded item must provide an `action` and a `who` value because both fields are rendered. |

The component has no explicit `loading` prop. Loading is obtained from `useLoadingScope`, which lets the surrounding loading boundary coordinate the component with other content without changing its public API.

## Rendering Behavior

The render path is controlled by the shared loading scope:

1. `useLoadingScope()` returns the current loading state.
2. While loading, the component creates an array with four `undefined` entries.
3. After loading, the component uses the supplied `steps` array unchanged.
4. Both paths are mapped into the same ordered-list row structure.
5. A loaded row shows its action and responsible party. A placeholder row shows heading and secondary-line skeletons.

```mermaid
flowchart TD
    Start["Render StorySteps"] --> ReadLoading["Read Loading Scope"]
    ReadLoading --> LoadingDecision{{"Loading?"}}
    LoadingDecision -->|"Yes"| PlaceholderRows["Create Four Placeholder Rows"]
    LoadingDecision -->|"No"| DataRows["Use Supplied Steps"]
    PlaceholderRows --> MapRows["Map Rows Into Ordered List"]
    DataRows --> MapRows
    MapRows --> RowDecision{{"Has Step Data?"}}
    RowDecision -->|"Yes"| LoadedContent["Render Action And Owner"]
    RowDecision -->|"No"| SkeletonContent["Render Text Skeletons"]
    LoadedContent --> Finish["Finish Row"]
    SkeletonContent --> Finish
```

### Loaded Rows

For each step, the component renders:

- A `StepNumber` whose number is the zero-based array index plus one.
- The step's `action` using `Span` with `size="h4"`.
- The step's `who` using `Span` with `tone="secondary"`.

The action and owner are placed in a flexible vertical content region. The row allows long content to shrink within the available width through `min-w-0` and `flex-1`.

### Loading Rows

Loading uses the constant `STORY_STEPS_SKELETON_COUNT`, currently set to four. Each placeholder retains the same number marker and row container as a loaded item. Its content is replaced with:

- `TextLinesByBreakpointSkeleton` configured as an `h4`-sized block with two lines on phones and one line at medium and large breakpoints.
- `TextLineSkeleton` configured as an `h6`-sized line with half-width styling.

This makes the loading state predictable and reduces layout movement when the actual text arrives. Each row is marked with `data-loading-item`, allowing shared loading behavior or styling to identify loading-capable items.

## Component Interaction

```mermaid
sequenceDiagram
    participant Parent as Story Parent
    participant Steps as StorySteps
    participant Scope as Loading Scope
    participant UI as Shared UI Primitives

    Parent->>Steps: Pass Security Story steps
    Steps->>Scope: Read loading state
    Scope-->>Steps: Loading or loaded
    alt Loading
        Steps->>UI: Render StepNumber and skeleton primitives
    else Loaded
        Steps->>UI: Render StepNumber and typography primitives
    end
    Steps-->>Parent: Render ordered step list
```

The interaction is synchronous from the component's perspective. There is no asynchronous work inside `StorySteps`; the only external state it reads is the loading value exposed by the shared loading scope.

## Markup And Layout

The outer element is an ordered list, which communicates that the steps have sequence and gives assistive technologies an ordered-list structure. Each step is an `li` with:

- A horizontal flex layout aligned to the start.
- A shared spacing token between the number and content.
- A bottom border separating rows, removed from the final row.
- Shared vertical padding tokens.
- A content column that can shrink and grow with the available space.

The row's number is derived from its rendered position. Consequently, loading placeholders are numbered one through four, and loaded rows are numbered according to their position in the supplied array.

## Identity And Reconciliation

Loaded rows use a key composed of the rendered index and the step action: `${i}-${step.action}`. Placeholder rows use the numeric index as their key. This gives loaded rows a stable identity when actions are distinct while keeping placeholder rows simple during loading.

Because the action participates in the key, callers should provide stable, meaningful action values. If two adjacent steps have the same action, their index still keeps the keys distinct.

## Data And Loading Contract

The component assumes that the security-story type defines a `steps` collection whose items expose `action` and `who`. It does not normalize missing fields, sort steps, or remove empty entries. Any ordering, validation, localization, or transformation should happen before the collection reaches `StorySteps`.

The loading scope is also a display contract rather than a data-fetching contract. A parent can render `StorySteps` while data is being acquired, and the component will show four placeholders. Once the loading scope becomes false, the component switches to the supplied array. If the array is empty after loading, the ordered list contains no rows.

## Accessibility Considerations

- The ordered-list element preserves the semantic sequence of the actions.
- Each row is represented by a list item.
- The visible `StepNumber` reinforces the same order presented by the list structure.
- The action is styled as the primary heading-like line, while the responsible party is visually secondary.
- Loading rows preserve the list and row structure rather than replacing the region with an unrelated loading surface.

The component itself does not add labels, links, buttons, or keyboard handlers. Interactive behavior, if any, belongs to the surrounding security-story experience.

## Dependencies

| Dependency | Role |
| --- | --- |
| `SecurityStory` from the security-story types module | Supplies the canonical type for the `steps` input and each step item. |
| `useLoadingScope` | Provides the loading state used to select loaded rows or placeholders. |
| `StepNumber` | Renders the numbered marker for each row. |
| `TextLineSkeleton` | Renders the secondary-line loading placeholder. |
| `TextLinesByBreakpointSkeleton` | Renders responsive loading lines for the primary action text. |
| `Span` | Renders the loaded action and responsible-party text with shared typography tokens. |

These dependencies are presentation and type primitives. `StorySteps` does not directly depend on a network client, cache, router, mutation, or browser API.

## Process Summary

```mermaid
flowchart TD
    Input["Security Story Steps Input"] --> ScopeCheck["Check Shared Loading Scope"]
    ScopeCheck -->|"Loading"| FourRows["Allocate Four Placeholder Rows"]
    ScopeCheck -->|"Loaded"| ExistingRows["Reuse Input Row Order"]
    FourRows --> NumberRows["Number Rows From Position"]
    ExistingRows --> NumberRows
    NumberRows --> ContentCheck["Resolve Row Content"]
    ContentCheck -->|"Step Exists"| ActionOwner["Action Plus Responsible Party"]
    ContentCheck -->|"Placeholder"| ResponsiveSkeleton["Responsive Action Skeleton Plus Owner Skeleton"]
    ActionOwner --> OrderedList["Ordered List Output"]
    ResponsiveSkeleton --> OrderedList
```

## Maintenance Notes

- Keep the skeleton count synchronized with the intended initial story shape if the product changes its loading presentation.
- Preserve the shared `SecurityStory['steps']` type instead of introducing a component-local duplicate.
- Keep the loaded and loading branches inside the same row structure so dimensions and numbering remain comparable.
- Preserve the ordered-list semantics when changing visual styling.
- If step actions become interactive, add that behavior at the appropriate parent or explicitly extend this component's contract rather than assuming the current text-only API supports it.
