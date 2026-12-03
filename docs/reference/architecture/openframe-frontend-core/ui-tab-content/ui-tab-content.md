# Ui Tab Content

The Ui Tab Content module provides a small, generic React panel host for tabbed interfaces. It chooses the panel component associated with the active tab, passes that component its typed props, and supplies a consistent empty state when no panel is available.

The implementation is published by the `@flamingo-stack/openframe-frontend-core` package and consumed by this application through the OpenFrame frontend core artifact.

## Purpose And Scope

Ui Tab Content separates tab selection from panel rendering. A parent component decides which panel corresponds to the current tab and passes that panel as `TabComponent`. Ui Tab Content then:

- establishes a minimum-height container for stable page layout;
- renders the selected panel with an optional props object;
- combines caller-provided styling with the default layout classes;
- renders a configurable empty state when the selected tab has no component; and
- keeps the panel component type and its props type coupled through a generic parameter.

The module does not own tab state, define tab identifiers, perform routing, or select a panel from a registry. Those responsibilities remain with the parent tab-navigation flow.

## Module Location And Ownership

The component is defined in the OpenFrame frontend core library:

- Package: `@flamingo-stack/openframe-frontend-core`
- Source file: `src/components/ui/tab-content.tsx`
- Exported component: `TabContent`
- Source: [Tab Content implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/tab-content.tsx)

This application consumes the library artifact rather than defining a local copy of the component.

## Architecture Overview

Ui Tab Content is a presentation boundary between a tab controller and one lazily chosen panel component. The controller supplies the current tab and the already-resolved component. The content host handles layout and the success or fallback rendering path.

```mermaid
flowchart LR
    Controller["Tab Controller"] -->|"activeTab and panel"| Content["TabContent"]
    Controller -->|"componentProps"| Content
    Content -->|"selected component and props"| Panel["Active Tab Panel"]
    Content -->|"no component"| Empty["Empty State"]
    Content -->|"minHeight and className"| Layout["Panel Layout"]
```

### Responsibility Boundaries

| Concern | Owner | Ui Tab Content Behavior |
|---|---|---|
| Active tab state | Parent controller | Receives `activeTab` as a string |
| Tab-to-component resolution | Parent controller | Receives `TabComponent` or `null` |
| Panel-specific input data | Parent controller | Receives the optional `componentProps` bag |
| Panel rendering | Ui Tab Content | Calls `React.createElement` with the selected component |
| Missing-panel feedback | Ui Tab Content | Renders the configurable empty state |
| Navigation and URL synchronization | Tab navigation layer | Outside this module's scope |

## Component API

### `TabContent`

`TabContent` is a generic function component. Its generic parameter `P` represents the props accepted by the selected tab panel. It defaults to `Record<string, never>`, which supports panels that do not require props.

| Prop | Type | Default | Description |
|---|---|---|---|
| `activeTab` | `string` | Required | Identifier of the tab currently selected by the parent. It is also used in the default fallback description. |
| `TabComponent` | `React.ComponentType<P> \| null` | Required | Panel component to render, or `null` when no panel is available. |
| `componentProps` | `P` | `undefined` | Props passed to `TabComponent`. The generic type couples this bag to the panel component. |
| `className` | `string` | `undefined` | Additional classes applied to the outer container. |
| `emptyStateTitle` | `string` | `Tab Not Found` | Heading shown when `TabComponent` is `null`. |
| `emptyStateDescription` | `string` | `undefined` | Custom fallback description. If omitted, the component describes the missing `activeTab`. |
| `minHeight` | `string` | `min-h-[400px]` | Minimum-height class applied to the outer container and the fallback content container. |

The internal `TabContentProps` interface is not exported as a separate public component in the supplied source. Its generic parameter is inferred from the `TabComponent` and `componentProps` values supplied by the caller.

## Rendering Model

The component always creates an outer `div` whose classes are built from `minHeight` and `className` using the shared `cn` utility. Rendering then follows one of two branches.

```mermaid
flowchart TD
    Start["Receive TabContent props"] --> Container["Build outer container classes"]
    Container --> Available{{"TabComponent available?"}}
    Available -->|"Yes"| Create["React.createElement with componentProps"]
    Create --> Panel["Render active tab panel"]
    Available -->|"No"| Fallback["Build fallback container"]
    Fallback --> Message["Render title and description"]
```

### Panel Branch

When `TabComponent` is truthy, Ui Tab Content renders it with `React.createElement(TabComponent, componentProps ?? null)`.

This approach has two important properties:

1. The props bag can be omitted for a panel that accepts no props.
2. The implementation does not need to assert that an absent props bag is an empty object or spread `undefined` into JSX.

The selected panel remains responsible for its own data fetching, event handling, loading states, and nested layout.

### Empty-State Branch

When `TabComponent` is `null`, Ui Tab Content renders a centered message inside a second container. The title defaults to `Tab Not Found`. The description uses the caller's `emptyStateDescription` when provided; otherwise it is generated as:

```text
The selected tab "<activeTab>" could not be found.
```

The fallback uses the same `minHeight` class as the outer container, so an unavailable panel preserves the intended vertical footprint.

## Type-Safe Panel Contracts

The generic parameter prevents the component and props bag from drifting apart. For example, a panel requiring a customer identifier can be paired with a matching props object:

```typescript
type CustomerPanelProps = {
  customerId: string;
};

function CustomerPanel({ customerId }: CustomerPanelProps) {
  return <section>{customerId}</section>;
}

<TabContent
  activeTab="customer"
  TabComponent={CustomerPanel}
  componentProps={{ customerId: "customer-123" }}
/>
```

For a panel with no props, omit `componentProps`:

```typescript
function SummaryPanel() {
  return <section>Summary</section>;
}

<TabContent activeTab="summary" TabComponent={SummaryPanel} />
```

The type relationship is expressed by `React.ComponentType<P>` and `componentProps?: P`. This gives TypeScript a single contract for the selected component and the values passed to it.

## Styling And Layout

Ui Tab Content uses the shared `cn` helper to compose class names. The styling model has two layers:

1. The outer container receives `minHeight` followed by the caller's `className`.
2. The empty-state container receives `minHeight` plus flexbox classes for centered alignment.

The default `minHeight` value is `min-h-[400px]`. Consumers can replace it with another class string when a page needs a different minimum panel height. Because `minHeight` is a class string rather than a numeric measurement, the caller can use an existing design-system utility or a project-specific layout class.

The component does not impose a fixed height, scrolling behavior, overflow policy, panel padding, or responsive breakpoint. Those choices belong to the panel or its surrounding page layout.

## Data And Control Flow

The parent owns the decision about which panel is valid. Ui Tab Content only consumes that decision and provides a stable rendering surface.

```mermaid
sequenceDiagram
    participant Parent as Tab Controller
    participant Content as TabContent
    participant Panel as Active Panel
    Parent->>Content: Pass activeTab and TabComponent
    Parent->>Content: Pass optional componentProps
    Content->>Content: Compose minHeight and className
    alt panel exists
        Content->>Panel: createElement with componentProps or null
        Panel-->>Content: Render panel output
    else panel missing
        Content-->>Content: Render fallback title and description
    end
    Content-->>Parent: Rendered tab content
```

## Integration Guidance

### Selecting A Panel

Resolve the tab identifier in the parent layer and pass the result directly. Use `null` when the identifier is unsupported or the panel is intentionally unavailable. Avoid making Ui Tab Content responsible for a second tab registry because that duplicates the controller's selection logic.

### Passing Panel Data

Keep `componentProps` limited to data and callbacks required by the selected panel. The generic contract is most useful when the panel's props are explicit and the parent passes the exact shape expected by that panel.

### Handling Unavailable Tabs

Use `emptyStateTitle` and `emptyStateDescription` when the unavailable state needs product-specific guidance. The default message is suitable for an invalid or stale tab identifier, but a page may provide a more actionable message for permissions, feature availability, or delayed configuration.

### Preserving Layout

Retain the default minimum height when switching among panels with different intrinsic sizes. Override `minHeight` only when the surrounding layout has a deliberate alternative requirement.

## Failure And Edge Cases

| Condition | Result |
|---|---|
| `TabComponent` is a valid component | The component is created with the supplied props bag or `null`. |
| `TabComponent` is `null` | A centered empty state is rendered. |
| `componentProps` is omitted | `React.createElement` receives `null` as the props argument. |
| `emptyStateDescription` is omitted | A description is generated from `activeTab`. |
| `className` is omitted | Only `minHeight` is applied to the outer container. |
| `minHeight` is omitted | Both relevant containers use `min-h-[400px]`. |
| `activeTab` is stale or unknown | The parent should provide `null`; the component displays the fallback message. |

The component does not catch exceptions thrown by a panel during rendering. Error boundaries, data-load failures, and retry behavior must be supplied by the surrounding application or by the panel itself.

## Accessibility Considerations

The fallback provides a semantic heading followed by descriptive paragraph text. The component does not create tab semantics such as `role="tablist"`, `role="tab"`, or `role="tabpanel"`; those semantics must be implemented by the tab-navigation and panel layers when required by the page.

When integrating Ui Tab Content into an accessible tab interface, ensure that the parent:

- exposes the selected state on the tab controls;
- associates each control with its panel;
- manages keyboard navigation between tabs; and
- keeps unavailable or permission-restricted panels understandable to assistive technology.

## Testing Guidance

Tests for consumers of Ui Tab Content should cover the contract between tab resolution and rendering:

- a valid panel is rendered for a selected tab;
- panel props reach the selected component unchanged;
- a no-props panel renders when `componentProps` is omitted;
- `null` renders the default empty state;
- custom empty-state title and description are respected;
- the fallback description includes the active tab when no custom description is supplied; and
- custom `minHeight` and `className` values are applied to the expected containers.

A focused test can use a small fixture panel that renders one prop value, which verifies both the generic contract and the runtime `createElement` call without coupling the test to a larger page.

## Dependencies And Related Concepts

The module has a narrow runtime dependency surface:

- React supplies `ComponentType`, `createElement`, and client-side component execution.
- The shared `cn` utility composes the layout class names.
- The parent tab-navigation flow supplies tab state and resolves the panel component.

The supplied module tree identifies the neighboring `Ui Tab Navigation` and `Ui Tab Selector` modules in the same library. They represent the selection and navigation concerns that commonly surround Ui Tab Content, while Ui Tab Content remains focused on rendering the selected panel or its fallback. No child modules are defined under Ui Tab Content.

## Maintenance Notes

When changing this component, preserve the following invariants:

1. `TabComponent` and `componentProps` must continue to share the same generic parameter.
2. The no-component path must remain visually stable through the minimum-height class.
3. The fallback must remain understandable when callers provide only `activeTab`.
4. The component must not silently take ownership of tab state or tab-to-component resolution.
5. Any new styling should continue to compose through `cn` rather than replacing caller classes.
