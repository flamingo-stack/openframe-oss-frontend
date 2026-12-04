# Navigation Header Global Search

The Navigation Header Global Search module provides the reusable search field displayed in an application header. It combines a search icon, a text input, and form submission behavior in a compact, theme-aware layout. The component supports both controlled and uncontrolled input usage so an application can either own the query state or let the component manage it locally.

The implementation is published by the `@flamingo-stack/openframe-frontend-core` package and consumed by this frontend application through that package. The source file is [`header-global-search.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/header-global-search.tsx).

## Module Scope

The module contains two public symbols:

| Symbol | Role |
| --- | --- |
| `HeaderGlobalSearch` | Client-side React component that renders and manages the header search field. |
| `HeaderGlobalSearchProps` | TypeScript contract for the query value, callbacks, placeholder, and styling extension points. |

The module is intentionally presentation-focused. It does not fetch search results, interpret a query, choose a destination, or perform routing. Those responsibilities remain with the application callback supplied through `onSubmit`.

## Architecture Overview

`HeaderGlobalSearch` is a leaf-level navigation control. The surrounding header supplies placement and any header-level background, while the component supplies the search form and input behavior.

```mermaid
flowchart LR
    App["Application Header"] --> Search["HeaderGlobalSearch"]
    Search --> Icon["SearchIcon"]
    Search --> Input["Text Input"]
    Search --> Form["HTML Form"]
    Search --> Callbacks["onChange and onSubmit"]
    Callbacks --> SearchLogic["Application Search Logic"]
```

### Dependency Boundaries

The component relies on three internal library dependencies:

| Dependency | Purpose |
| --- | --- |
| `cn` from `utils/cn` | Merges the component's default utility classes with an optional `className`. |
| `HUBSPOT_DO_NOT_COLLECT_FORM_PROPS` from `utils/hubspot-collected-forms` | Adds the library's opt-out form attributes so the search query is not collected by HubSpot form tracking. |
| `SearchIcon` from `icons-v2-generated` | Renders the visual search affordance beside the input. |

These dependencies are implementation details of the published frontend-core artifact. Consumers interact with the module through `HeaderGlobalSearch` and `HeaderGlobalSearchProps` rather than importing the dependencies directly.

## Public API

### HeaderGlobalSearchProps

`HeaderGlobalSearchProps` exposes the following inputs:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | `string` | `''` | Current query value. It is used as the displayed value whenever `onChange` is supplied. |
| `onChange` | `(value: string) => void` | Not set | Receives each new input value. Its presence switches the component to controlled behavior. |
| `onSubmit` | `(value: string) => void` | Not set | Receives the current query when the form is submitted or Enter is pressed. |
| `placeholder` | `string` | `Global Search` | Placeholder shown when the query is empty. |
| `className` | `string` | Not set | Additional classes merged into the form's default classes. |

All props are optional. As a result, the component can render as a visually complete search field even when no consumer callback is supplied, although no external search action occurs without `onSubmit`.

### Export Forms

The component is available as both a named export and the module's default export:

```typescript
import HeaderGlobalSearch from '.../header-global-search'
import { HeaderGlobalSearch } from '.../header-global-search'
```

The import path above is illustrative only. Applications should import the component from the package entry point configured by their frontend build rather than depending on an internal source path.

## State Management

The component supports two modes selected by whether `onChange` is present.

```mermaid
flowchart TD
    Start["Render Component"] --> HasChange{"onChange Provided?"}
    HasChange -->|"Yes"| Controlled["Read value Prop"]
    HasChange -->|"No"| Uncontrolled["Read Internal State"]
    Controlled --> Display["Display currentValue"]
    Uncontrolled --> Display
    Display --> InputChange["User Changes Input"]
    InputChange --> HasChange
```

### Controlled Mode

When `onChange` is provided:

1. The displayed value is `value` from the parent.
2. Each input change calls `onChange(newValue)`, where `newValue` is the input's current text.
3. The parent is responsible for updating `value` if the new text should remain visible.
4. Submission callbacks receive the latest displayed `value`.

This mode is appropriate when search state is shared with a query parameter, a search-results view, analytics, or another header control.

### Uncontrolled Mode

When `onChange` is omitted:

1. The component initializes local state from the initial `value` prop.
2. Each input change updates that local state.
3. The local state becomes the displayed `currentValue`.
4. The optional `onSubmit` callback receives the local value when submitted.

The local state is initialized from `value`; it is not synchronized with later `value` prop changes in uncontrolled mode. Consumers that need external updates should use controlled mode by supplying both `value` and `onChange`.

## Event And Submission Flow

The component exposes two submission paths: the form's submit event and the input's Enter key handler.

```mermaid
sequenceDiagram
    participant User
    participant Input
    participant Search as HeaderGlobalSearch
    participant App as Application Callback
    User->>Input: Type query text
    Input->>Search: onChange event
    Search->>Search: Select controlled or internal state
    Search-->>App: onChange(query), when configured
    User->>Input: Press Enter or submit form
    Input->>Search: Key handler or form submit handler
    Search->>Search: Prevent default form navigation on submit
    Search-->>App: onSubmit(currentValue), when configured
```

### Change Handling

`handleChange` reads `event.target.value`. In controlled mode it forwards that value to `onChange`; otherwise it stores the value in component state. The input is always rendered with the resulting `currentValue`, so the component remains a controlled HTML input internally even when its state is local.

### Form Submission

`handleSubmit` prevents the browser's default form navigation and invokes `onSubmit` with `currentValue` when the callback exists. This allows the parent to decide whether to navigate, issue a request, open a result panel, or perform another action.

### Enter Handling

`handleKeyDown` invokes `onSubmit(currentValue)` when the pressed key is `Enter`. It does not call `preventDefault` itself. Consumers should test the behavior of their host form and callback integration if they need to guarantee that an Enter key produces exactly one submission notification.

## Rendering And Styling

The rendered structure is a form containing a search icon and a text input:

```mermaid
flowchart TD
    HeaderCell["Header Cell"] --> Form["Search Form"]
    Form --> SearchIcon["Search Icon"]
    Form --> TextInput["Text Input"]
```

The form uses the following layout and appearance characteristics:

- `flex`, `flex-1`, and `items-center` allow the field to fill available header space and align its contents.
- `h-full` makes the form match the height of its containing header cell.
- `gap-2` and `px-3` provide spacing around the icon and input.
- `bg-transparent` deliberately lets the parent header provide the visible background. This is important when a platform-specific header supplies a custom background class.
- The icon uses `h-6 w-6 shrink-0` and `text-ods-text-secondary` so it remains a fixed-size secondary visual cue.
- The input uses `min-w-0 flex-1` so it can shrink inside a constrained header without forcing overflow.
- `text-h4`, `text-ods-text-primary`, and `placeholder:text-ods-text-secondary` apply the design-system typography and semantic text colors.
- `border-none outline-none` removes the browser's default border and outline styling. Focus visibility therefore depends on the surrounding design-system or application styling strategy.
- `className` is merged onto the form through `cn`, allowing callers to add or override utility classes.

## Integration Pattern

A parent that owns query state can use the controlled form below:

```tsx
const [query, setQuery] = useState('')

<HeaderGlobalSearch
  value={query}
  onChange={setQuery}
  onSubmit={(submittedQuery) => {
    runGlobalSearch(submittedQuery)
  }}
  placeholder="Search customers, devices, and tickets"
/>
```

An application that does not need to share the live query can use the uncontrolled form below:

```tsx
<HeaderGlobalSearch
  onSubmit={(submittedQuery) => {
    runGlobalSearch(submittedQuery)
  }}
/>
```

In both cases, the search component reports the query but does not define what a successful search means. The callback should handle trimming, validation, debouncing, request cancellation, result rendering, and navigation when those behaviors are required.

## Accessibility And Interaction Considerations

The implementation uses a native form and native text input, which gives the browser standard text-entry and form semantics. The following considerations apply to host applications:

- Supply a meaningful `placeholder` for the product context, but do not rely on placeholder text as the only accessible name for the input.
- Ensure the containing header or an integration wrapper provides an accessible label, such as a visible label or an appropriate labeling relationship, if the rendered product surface requires one.
- Keep the `onSubmit` callback resilient to empty values because the component does not reject or normalize empty queries.
- Consider focus styling when overriding `className`; the component removes the input's default outline.
- Test keyboard behavior in the actual header composition, especially if the component is nested within another form or a command/search overlay.

## Data And Privacy Boundary

The component does not make network requests and does not persist the search value. Its only data output is the string passed to `onChange` and `onSubmit`. The form spreads `HUBSPOT_DO_NOT_COLLECT_FORM_PROPS`, which explicitly marks this form as excluded from the library's HubSpot-collected form behavior. Any subsequent search request, logging, analytics, or persistence is the responsibility of the parent application.

## Runtime Behavior Summary

```mermaid
stateDiagram-v2
    [*] --> Ready
    Ready --> Editing: User changes text
    Editing --> Editing: Query changes
    Editing --> Submitted: Submit form or press Enter
    Ready --> Submitted: Submit empty or initial query
    Submitted --> Ready: Parent handles submission
```

| Concern | Behavior |
| --- | --- |
| Query storage | Parent-owned when `onChange` exists; otherwise local React state. |
| Search execution | Not performed by the component. |
| Routing | Not performed by the component. |
| Persistence | None in the component. |
| Network access | None in the component. |
| Form navigation | Prevented by the form submit handler. |
| Enter support | Yes, through the input key handler. |
| Styling extension | `className` is merged onto the form. |
| Platform background | Inherited through a transparent form background. |

## Maintenance Guidance

When changing this module, preserve the separation between header presentation and search execution. Changes should be evaluated against the following compatibility points:

1. Controlled consumers must continue to receive every changed value through `onChange`.
2. Uncontrolled consumers must continue to see local edits reflected in the input.
3. Both submit paths must provide the same `currentValue` representation.
4. The form must remain transparent so the containing header controls the background.
5. The HubSpot opt-out form properties must remain attached to the form.
6. Changes to focus, keyboard, or form behavior should be tested in the complete header composition, not only in isolation.

## Known Limitations

- The component does not trim whitespace, validate query length, or suppress empty submissions.
- The component does not debounce input changes or submissions.
- The uncontrolled local state does not follow later changes to the initial `value` prop.
- The component does not render result suggestions, loading states, errors, or result counts.
- The component does not provide a dedicated label prop or an explicit accessibility description.
- Enter handling and native form submission should be verified by consumers when duplicate callback delivery would be problematic.
