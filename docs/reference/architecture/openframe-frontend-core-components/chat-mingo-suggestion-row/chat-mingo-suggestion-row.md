# Chat Mingo Suggestion Row

The Chat Mingo Suggestion Row module provides the compact, interactive row used to present one suggested Mingo action beneath a new chat greeting. It supports both loaded and loading states, keeps rows visually aligned when descriptions are absent, and exposes accessible names and descriptions for assistive technology.

The implementation is supplied by the OpenFrame OSS Library and is consumed by this repository's web application. The source file is [`mingo-suggestion-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-suggestion-row.tsx).

## Purpose

A suggestion row turns a `MingoQuickAction` into a consistent button with:

- An optional action icon.
- A primary action label.
- An optional secondary description or prompt.
- A loading skeleton that preserves the loaded row's height.
- A framed or plain visual presentation.
- Disabled interaction and loading semantics while content is unavailable.

The component is intentionally presentational. It does not fetch suggestions, select an action, or manage chat state. The caller supplies the action data and click handler.

## Component Overview

```mermaid
flowchart TD
    Caller["Mingo Suggestions Container"] --> Row["Mingo Suggestion Row"]
    Action["Mingo Quick Action"] --> Row
    Scope["Loading Scope"] --> Row
    Row --> Button["Row Button"]
    Button --> Icon["Action Icon"]
    Button --> Text["Label And Description"]
    Button --> Skeleton["Loading Skeleton"]
    Button --> Event["Action On Click"]
```

`MingoSuggestionRow` renders a single `Button` with the `row` variant. The caller can render multiple rows in a list or marquee and decide when the rows are framed, plain, or loading.

## Core Components

### MingoSuggestionRow

`MingoSuggestionRow` is the exported React component. It combines explicit loading from the `loading` prop with loading inherited from `useLoadingScope`. It then renders either action content or fixed-size skeleton content.

### MingoSuggestionRowProps

`MingoSuggestionRowProps` defines the component's public input:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `action` | `MingoQuickAction \| undefined` | `undefined` | Suggested action data, including its label, optional description or prompt, optional icon, and click handler. |
| `loading` | `boolean` | `false` | Explicitly puts the row into its loading state. |
| `plain` | `boolean` | `false` | Removes the framed tone for rows displayed inside a scrolling list. |

The component accepts an absent `action` without throwing. In that case, it renders an empty loaded row unless loading is active. Callers should normally provide an action for the loaded state.

## Rendering Behavior

### Loaded State

When loading is false, the row renders the following content:

1. The action icon, when present, inside a fixed `size-5` container.
2. The action label as the primary, truncated line.
3. The action description, or its prompt as a fallback, as a secondary, truncated line when it differs from the label.
4. The action's `onClick` handler on the button.

The description selection is equivalent to:

```typescript
const told = action?.description ?? action?.prompt;
const tells = told !== undefined && told !== action?.label;
```

Consequently, an empty or missing description falls back to the prompt, while a secondary line is omitted when the resulting text exactly matches the label.

### Loading State

Loading is active when either the component's `loading` prop or the surrounding loading scope is active:

```typescript
const loading = useLoadingScope() || loadingProp;
```

In this state, the row:

- Disables the button.
- Sets `aria-label` to `Loading suggestion`.
- Sets `aria-busy` to true.
- Replaces the icon with a square `UnifiedSkeleton`.
- Replaces the label with an `h4` `TextLineSkeleton` sized to two-fifths of the available text width.
- Replaces the secondary line with an `h6` `TextLineSkeleton` sized to four-fifths of the available text width.
- Omits loaded-state label and description references from `aria-labelledby` and `aria-describedby`.

The skeleton arrangement deliberately mirrors the two-line loaded layout. This prevents the suggestion list from shifting when asynchronous action data arrives.

### Plain And Framed Presentation

The root button always uses the `row` variant. When `plain` is false, it receives `data-tone="framed"`; when `plain` is true, the tone attribute is omitted. The plain mode is intended for a row inside a scrolling list, where the parent supplies the surrounding visual treatment.

## Layout And Sizing

The component defines two exported sizing constants:

- `MINGO_SUGGESTION_ROW_HEIGHT` is the total height of a plain row, including vertical row padding and the two text lines.
- `SUGGESTION_TEXT_HEIGHT` is an internal expression representing the primary and secondary line heights.

The text container applies the same two-line minimum height to both loaded and loading content:

```typescript
style={{ minHeight: `calc(${SUGGESTION_TEXT_HEIGHT})` }}
```

The spacing expression intentionally includes spaces around the plus and minus operators. CSS `calc()` parsing can discard a dimension when those operators are not surrounded by spaces. Consumers that size a marquee or scrolling container should use `MINGO_SUGGESTION_ROW_HEIGHT` rather than duplicating the calculation.

## Interaction Flow

```mermaid
sequenceDiagram
    participant Parent as "Suggestion Parent"
    participant Row as "Mingo Suggestion Row"
    participant Scope as "Loading Scope"
    participant User as "User"

    Parent->>Row: Render action and loading inputs
    Row->>Scope: Read scoped loading state
    Scope-->>Row: Return scoped loading state
    Row->>Row: Combine scoped and explicit loading
    alt Loading is active
        Row-->>Parent: Render disabled skeleton row
        User->>Row: Attempt to activate row
        Row-->>User: Ignore activation because button is disabled
    else Loading is inactive
        Row-->>Parent: Render action label and optional details
        User->>Row: Activate suggestion
        Row->>Parent: Invoke action onClick
    end
```

The row does not wrap or transform the click callback. The callback belongs to the supplied action, so navigation, composer population, or chat submission remains the responsibility of the caller.

## Accessibility Contract

The component uses `useId` to create stable, instance-local identifiers for the loaded label and optional secondary text.

### Loaded Accessibility

- `aria-labelledby` points to the label span.
- `aria-describedby` points to the secondary span only when the description or prompt is displayed.
- The icon wrapper is `aria-hidden`, preventing decorative icon content from becoming part of the accessible name.
- The label and secondary text use truncation for visual layout, while the secondary span exposes the full value through its `title` attribute.

### Loading Accessibility

- The button has the accessible name `Loading suggestion`.
- `aria-busy` communicates that the row is still being populated.
- Loaded text references are removed because the label and description are not present in the loading branch.
- The disabled state prevents an incomplete suggestion from being activated.

This distinction keeps the accessible name accurate across the content transition and avoids references to DOM nodes that do not exist in the current render.

## Dependency Relationships

```mermaid
flowchart LR
    ActionType["Mingo Quick Action Type"] --> RowProps["Mingo Suggestion Row Props"]
    RowProps --> Component["Mingo Suggestion Row"]
    LoadingScope["use Loading Scope"] --> Component
    Component --> RowButton["Button With Row Variant"]
    Component --> UnifiedSkeleton["Unified Skeleton"]
    Component --> TextLineSkeleton["Text Line Skeleton"]
    Component --> CSSVars["Typography And Spacing Variables"]
```

The direct implementation dependencies are:

- `MingoQuickAction`, imported as a type from the Mingo welcome component module, supplies the action shape consumed by `action`.
- `useLoadingScope` contributes inherited loading state from the surrounding UI loading boundary.
- `Button` provides the row button primitive and its `row` variant.
- `UnifiedSkeleton` supplies the loading icon placeholder.
- `TextLineSkeleton` supplies the two text placeholders.
- Typography and spacing custom properties define the stable row dimensions.

The component does not directly depend on NATS, chat transport, suggestion retrieval, or persistence. Those concerns are above this presentation layer.

## Process Flow

```mermaid
flowchart TD
    Start["Receive Props"] --> ReadScope["Read Loading Scope"]
    ReadScope --> Combine["Combine Scope And Prop Loading"]
    Combine --> Decision{{"Loading Active?"}}
    Decision -->|"Yes"| LoadingView["Render Disabled Skeletons"]
    Decision -->|"No"| ReadAction["Read Action Label And Details"]
    ReadAction --> IconDecision{{"Action Icon Present?"}}
    IconDecision -->|"Yes"| RenderIcon["Render Decorative Icon"]
    IconDecision -->|"No"| SkipIcon["Skip Icon Container"]
    RenderIcon --> RenderText["Render Label And Optional Description"]
    SkipIcon --> RenderText
    RenderText --> BindClick["Bind Action On Click"]
    LoadingView --> EndState["Return Row"]
    BindClick --> EndState
```

## Integration Guidance

Use the component when the surrounding feature already owns the suggestion collection and action behavior. A typical integration supplies one action per row and uses `plain` for rows inside a marquee or other parent-managed list.

```tsx
<MingoSuggestionRow
  action={{
    label: 'Investigate a device',
    description: 'Review device health and recent activity',
    icon: <DeviceIcon />,
    onClick: openDeviceInvestigation,
  }}
  plain
/>
```

For an asynchronous list, a parent can render the same row before action data is available:

```tsx
<MingoSuggestionRow loading plain />
```

If a loading boundary already surrounds the list, the parent can rely on the inherited scope instead of passing `loading` to every row. Explicit loading remains useful when only one row is waiting for data.

## Invariants And Edge Cases

- The action label is allowed to be absent at the type level because `action` is optional. The row remains structurally valid, but callers should avoid presenting an empty loaded row.
- `description` takes precedence over `prompt` when both are present.
- A secondary line is hidden when its resolved value equals the label, avoiding redundant accessible and visual text.
- The icon is not announced separately because it is decorative in this interaction.
- The row remains at least two text lines high even when the secondary line is omitted.
- The button is disabled during loading, so a stale or partial action cannot be activated during the transition.
- `className="min-w-0"` allows the text column to shrink and enables truncation within constrained horizontal layouts.
- Each instance gets independent IDs from `useId`, preventing label collisions when multiple suggestions are rendered together.

## Testing Considerations

Tests for this module should verify behavior rather than implementation styling alone:

1. An action label renders in the loaded state.
2. `description` renders when present and different from the label.
3. `prompt` is used when `description` is absent.
4. The secondary line is omitted when the resolved detail equals the label.
5. The action icon is rendered when provided and is hidden from the accessibility tree.
6. Clicking a loaded row invokes the supplied action callback.
7. Explicit loading renders both skeleton lines, disables the button, and sets loading accessibility attributes.
8. Scoped loading produces the same loading behavior as explicit loading.
9. Plain mode omits the framed tone, while the default mode applies it.
10. Multiple rows receive distinct accessible identifiers.

## Operational Boundaries

Chat Mingo Suggestion Row is a reusable UI leaf. It does not define:

- How suggestions are generated or ordered.
- How a suggestion is submitted to Mingo.
- How chat sessions or dialog state are stored.
- How loading scopes are created or ended.
- How the parent list scrolls or measures its viewport.

Those responsibilities belong to the surrounding Mingo chat and suggestion orchestration components. This separation lets the row remain usable in a welcome surface, a quick-action list, or a scrolling suggestion presentation without coupling it to a particular data source.
