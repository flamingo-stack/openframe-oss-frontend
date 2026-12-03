# Ui Loading Scope

The Ui Loading Scope module provides the shared loading-state primitives used by OpenFrame frontend applications. It lets a page keep its normal component tree mounted while individual components render their own skeletons, prevents interaction with incomplete data, and exposes one accessible loading announcement for each loading region.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. Its implementation is in the verified upstream source file [`loading-scope.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/loading-scope.tsx).

## Purpose And Design Principles

Ui Loading Scope standardizes four concerns that otherwise tend to become inconsistent across pages:

- **Skeleton ownership:** a component that reads data decides when to render its own skeleton.
- **Stable mounting:** loading wrappers remain mounted and switch state through props, avoiding unnecessary remounts when data arrives.
- **Interaction safety:** incomplete content and controls become inert and are hidden from assistive technology while loading.
- **Accessible announcements:** a loading region exposes one polite, visually hidden status instead of making every skeleton announce itself.

A loading scope does not fetch data, invent placeholder copy, or select a page-wide replacement component. The component that owns the read owns its skeleton and loading decision.

## Architecture Overview

The module is a small React context layer. `LoadingScope` stores whether an outer loading state is active. Components read that state through `useLoadingScope`, while the specialized wrappers apply accessibility and interaction behavior around the same context.

```mermaid
flowchart TD
    Page["Page loading region"] --> Scope["LoadingScope context"]
    Scope --> Hook["useLoadingScope"]
    Hook --> Skeleton["Component-owned skeleton"]
    Scope --> Inert["Inert and hidden content"]
    Scope --> Status["One polite LoadingStatus"]
    Scope --> Items["LoadingItems list repetition"]
    Props["data-* props"] --> ItemProps["loadingItemProps"]
    ItemProps --> Skeleton
```

The context value is boolean:

- An active outer scope forces descendants into loading mode.
- A nested scope may activate its own loading mode when no outer scope is active.
- A nested scope cannot turn off an active outer scope.
- A `bare` scope changes context without adding a wrapper element.

## Component Relationships

The public primitives form two layers. The first layer controls scope state; the second layer provides specialized behavior for component reads and controls.

```mermaid
flowchart LR
    Scope["LoadingScope"] --> Hook["useLoadingScope"]
    When["LoadingWhen"] --> Bare["bare LoadingScope"]
    When --> Announced["AnnouncedLoadingScope"]
    Announced --> Scope
    Announced --> Status["LoadingStatus"]
    Inert["InertWhileLoading"] --> Control["Static control"]
    Items["LoadingItems"] --> Rows["Repeated skeleton rows"]
    Markers["loadingItemProps"] --> Rows
```

### `LoadingScope`

`LoadingScope` is the context provider and, unless `bare` is enabled, the DOM wrapper for a loading region.

```typescript
<LoadingScope active={loading}>
  <CustomerDetails />
</LoadingScope>
```

The component accepts these props:

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `children` | `ReactNode` | Required | Content rendered inside the scope. |
| `className` | `string` | Unset | Additional classes applied to the wrapper. While active, the scope also adds `pointer-events-none select-none`. |
| `bare` | `boolean` | `false` | Provides loading context without adding an element. Useful when a component's markup must remain unchanged. |
| `active` | `boolean` | `true` | Enables the scope when there is no active outer scope. It cannot override an active outer scope. |
| `as` | `ElementType` | `div` | Selects the wrapper element. The implementation also supports a `contents` box when preserving a flex layout is important. |

When a scope starts loading without an outer scope, its wrapper receives `aria-busy="true"`. While active, the wrapper receives `aria-hidden` and `inert`, making the loading content unavailable to assistive technology and user interaction. The status announcement is deliberately rendered outside this hidden region.

### `useLoadingScope`

`useLoadingScope()` returns whether the current component is inside an active loading scope. A data-reading component normally combines that value with its own read state:

```typescript
const loading = useLoadingScope() || !customer;

if (loading) {
  return <CustomerDetailsSkeleton data-loading-item />;
}

return <CustomerDetails customer={customer} />;
```

This keeps the loading decision at the component boundary. The component continues to own both its loaded view and its skeleton.

### `LoadingWhen`

`LoadingWhen` keeps its children mounted and switches a local loading scope through the `loading` prop. It has two modes:

- Without `label`, it uses a bare scope and adds no element or announcement. This is appropriate for an inline component whose parent already announces the loading region.
- With `label`, it delegates to `AnnouncedLoadingScope`, adding a region wrapper and a polite status while the read is pending.

```typescript
<LoadingWhen loading={!health} label="Loading device health">
  <StatusBadge text={healthLabel} variant="button" />
</LoadingWhen>
```

The stable wrapper is important: when `loading` changes, the child is not replaced by a different loading branch and remounted solely because the read completed.

### `AnnouncedLoadingScope`

`AnnouncedLoadingScope` combines a `LoadingScope` with a `LoadingStatus`. It always renders the scope element, but only renders the status when all of the following are true:

1. `status` is not disabled.
2. `active` is true.
3. There is no active outer loading scope.

This prevents nested regions from producing duplicate announcements. Set `status={false}` for an inline loading part that should not announce independently.

```typescript
<AnnouncedLoadingScope label="Loading ticket messages" active={messagesLoading}>
  <TicketMessages messages={messages} />
</AnnouncedLoadingScope>
```

### `LoadingStatus`

`LoadingStatus` renders a visually hidden `role="status"` with `aria-live="polite"`. It is the module's single announcement primitive and should normally be used through `AnnouncedLoadingScope` or a labelled `LoadingWhen`.

```typescript
<LoadingStatus label="Loading ticket messages" />
```

The status is outside the `aria-hidden` loading wrapper, so assistive technology can still read it while the visual content is inert.

### `InertWhileLoading`

`InertWhileLoading` wraps static controls whose labels and structure are known but whose subject data is not ready. It does not replace the control with a skeleton. Instead, it always renders the same wrapper and toggles `inert` and `aria-hidden`.

```typescript
<InertWhileLoading loading={loading}>
  <Button onClick={onOpen}>Open details</Button>
</InertWhileLoading>
```

The default wrapper classes are `inline-flex shrink-0`, which preserve the control's footprint. Supply a different `className` when the control participates in another layout. A loading control must not rely on a local no-op handler to provide safety; the inert wrapper prevents activation.

### `LOADING_NOOP`

`LOADING_NOOP` is a shared empty handler for APIs that require a callback even when a control is displayed inert during loading. It returns `undefined` and performs no work. Prefer `InertWhileLoading` as the primary interaction guard rather than scattering component-specific no-op functions.

### `loadingItemProps`

`loadingItemProps(props)` extracts only `data-*` properties from an object. It is intended to forward list-item markers from a loaded item to its skeleton, preserving the metadata used by list layout and height calculations.

```typescript
<RowSkeleton {...loadingItemProps(rowProps)} />
```

Non-`data-*` props are intentionally excluded. This avoids passing loaded data, event handlers, or unrelated component configuration into a skeleton.

### `LoadingItems`

`LoadingItems` repeats a skeleton-producing callback `count` times and assigns the React keys centrally. The caller supplies the list's meaningful page size, limit, or declared typical count rather than embedding a new literal in the loading primitive.

```typescript
<LoadingItems count={pageSize}>
  {() => <RowSkeleton data-loading-item />}
</LoadingItems>
```

The callback receives the zero-based item index, which can be used for deterministic variation when a list skeleton needs it:

```typescript
<LoadingItems count={pageSize}>
  {(index) => <RowSkeleton data-loading-item data-skeleton-index={index} />}
</LoadingItems>
```

## Loading And Accessibility Flow

The following sequence shows how a labelled component read is exposed to users and assistive technology.

```mermaid
sequenceDiagram
    participant Page as Page
    participant Scope as LoadingScope
    participant Child as Child component
    participant AT as Assistive technology
    Page->>Scope: Set active loading state
    Scope->>Child: Provide true through context
    Child->>Child: Draw component-owned skeleton
    Scope->>Scope: Set inert and aria-hidden on content
    Scope->>AT: Expose aria-busy on the region
    Scope->>AT: Read one polite LoadingStatus
    Page->>Scope: Set active to false when data arrives
    Scope->>Child: Preserve mounted tree and provide false
    Scope->>AT: Remove the loading status
```

## Nested Scope Semantics

Nested scopes are intentionally monotonic while loading. The effective state is equivalent to the outer state OR the nested scope's requested state. This guarantees that a child cannot appear ready while the parent is still loading.

```mermaid
flowchart TD
    Outer["Outer scope active?"] --> Decision{{"Effective loading?"}}
    Local["Local active?\nused when no outer scope"] --> Decision
    Decision -->|"Yes"| Hidden["Skeletons, inert content, hidden region"]
    Decision -->|"No"| Ready["Normal component rendering"]
    Hidden --> Announce["Outer region makes one announcement"]
```

A nested labelled scope suppresses its own status when an outer scope is active. The outer scope therefore remains the single source of the loading announcement for the whole region.

## Recommended Integration Pattern

Use one loading decision per data-reading component and keep the component mounted when the read changes:

```typescript
function CustomerSummary({ customer }: { customer?: Customer }) {
  const parentLoading = useLoadingScope();
  const loading = parentLoading || customer === undefined;

  return (
    <LoadingWhen loading={loading} label="Loading customer summary">
      {loading ? (
        <CustomerSummarySkeleton />
      ) : (
        <CustomerSummaryContent customer={customer} />
      )}
    </LoadingWhen>
  );
}
```

For a component that already owns the exact skeleton branch, use the context directly so the parent does not choose the child's skeleton:

```typescript
function CustomerRow({ customer }: CustomerRowProps) {
  if (useLoadingScope() || customer === undefined) {
    return <CustomerRowSkeleton {...loadingItemProps({ 'data-loading-item': true })} />;
  }

  return <CustomerRowContent customer={customer} />;
}
```

For controls that are safe to display but unsafe to activate before their subject is available, use `InertWhileLoading`:

```typescript
<InertWhileLoading loading={customer === undefined}>
  <CustomerActions onOpen={onOpen} />
</InertWhileLoading>
```

## State And DOM Guarantees

| Situation | Content state | Accessibility state | Mounting behavior |
| --- | --- | --- | --- |
| Active outer scope | Descendants draw loading states | Content is inert and hidden; outer status announces once | Existing tree remains mounted where wrappers are used |
| Local labelled loading | Region is inert and hidden | Local polite status announces unless an outer scope is active | Region and children remain present |
| Local unlabelled loading | Children receive loading context | No additional region or status is created | Markup shape is preserved |
| Static control loading | Control remains visually present | Wrapper is inert and hidden | Control is not remounted |
| Loaded state | Components draw real data | Loading attributes and status are removed | Stable wrappers transition off |

## Implementation Notes For Maintainers

- The context is created with `false`, so components outside a scope behave as loaded components unless their own data is absent.
- `LoadingScope` uses `ElementType`, allowing consumers to select a semantic wrapper appropriate to the surrounding layout.
- The `bare` option changes context without changing the DOM tree, which is useful for inline loading decisions and helps avoid layout shifts.
- `aria-busy` is applied only by a scope that starts the loading state. Nested scopes do not compete with the outer region.
- `aria-hidden` and `inert` are applied to the loading region, while the live status is placed beside it rather than inside it.
- `loadingItemProps` is deliberately limited to `data-*` markers, making skeleton prop forwarding predictable.
- `LoadingItems` owns list keys, so callers should not add a second key layer around the callback result.

## Testing And Review Guidance

When changing this module or a consumer, verify the following behaviors:

1. A child cannot escape an active outer scope by setting `active={false}`.
2. A labelled nested scope does not produce a duplicate status while an outer scope is active.
3. A scope's content is not interactive while loading.
4. The loading status remains available to assistive technology even though the content region is hidden.
5. Switching from loading to loaded does not unnecessarily remount controls or data components.
6. Skeletons preserve the loaded item's relevant `data-*` markers.
7. List skeleton counts come from the list's declared page size or limit.
8. An unlabelled `LoadingWhen` does not add an unexpected wrapper element.

## Module Boundary

Ui Loading Scope is a UI-state and accessibility utility. It does not own network requests, cache state, data fetching, error presentation, or skeleton visual design. Those responsibilities remain with the consuming page and component. The module supplies the context and DOM semantics that make those independently owned loading states consistent.
