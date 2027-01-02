# Loading Scope Ui

The Loading Scope Ui module provides a coordinated loading-state contract for React components in the OpenFrame frontend. It lets a page expose one loading region while each data-reading component renders its own skeleton, preserves the mounted component tree during transitions, and prevents controls from acting on data that is not ready.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source analyzed for this documentation is [`loading-scope.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/loading-scope.tsx).

## Purpose And Design Principles

Loading Scope Ui is deliberately a coordination layer rather than a data-fetching layer. It does not fetch, mutate, invent placeholder copy, or decide whether a read has completed. The page or component that owns the read supplies the `loading` value and supplies the skeleton for its own layout.

The module follows these principles:

- **Component-owned skeletons:** A component that displays read data owns a corresponding skeleton with the same layout and static copy. Read-dependent regions become skeletons while loading.
- **One loading switch:** Components use `LoadingScope`, `LoadingWhen`, or their own `loading` prop in one place instead of duplicating loading branches.
- **Stable mounting:** Loading switches preserve the element tree where possible, so loaded content is not unnecessarily remounted when data arrives.
- **Nested scope propagation:** An active outer scope keeps descendants in loading mode. A nested scope can stop contributing its own loading state, but it cannot cancel an active outer scope.
- **Accessible loading regions:** The scope that starts loading is busy, hidden from assistive technology, and inert. A single polite status announces the loading label outside the hidden region.
- **Inactive controls:** Static controls remain visibly rendered but cannot receive interaction while their subject data is loading.

## Architecture Overview

Loading Scope Ui uses one React context containing a boolean loading state. `LoadingScope` establishes the state, `LoadingWhen` switches child behavior without adding a wrapper when no label is supplied, and `AnnouncedLoadingScope` adds the accessible status pattern when a label is supplied.

```mermaid
flowchart TD
    Page["Page Loading State"] --> Scope["LoadingScope"]
    Scope --> Context["LoadingScopeContext"]
    Context --> Child["Data Reading Component"]
    Child --> Hook["useLoadingScope"]
    Hook --> Skeleton["Component Skeleton"]
    Scope --> Status["LoadingStatus"]
    Child --> Switch["LoadingWhen"]
    Switch --> Announced["AnnouncedLoadingScope"]
    Switch --> RealContent["Loaded Component Content"]
    Child --> Controls["InertWhileLoading"]
    Child --> Items["LoadingItems"]
```

## Public Components And Utilities

### LoadingScope

`LoadingScope` creates a loading region around its children.

```typescript
function LoadingScope(props: {
  children: ReactNode;
  className?: string;
  loading?: boolean;
  as?: ElementType;
}): JSX.Element;
```

Behavior:

- Reads the outer context and computes `on` as `outer || loading`.
- Defaults `loading` to `true`, making an unconfigured scope active.
- Provides the effective state to all descendants.
- Renders the region using `div` by default or the supplied `as` element.
- Sets `aria-busy="true"` only when this scope starts loading and there is no active outer scope.
- Sets `aria-hidden` and `inert` while loading.
- Adds `pointer-events-none` and `select-none` while loading, in addition to the supplied class name.
- Keeps the wrapper mounted when `loading` changes.

The `as` prop supports layout-sensitive cases. A `contents` element can preserve a flex parent's layout when a normal wrapper would affect it.

### useLoadingScope

`useLoadingScope` returns the current context value.

```typescript
function useLoadingScope(): boolean;
```

A data-reading component typically combines the scope state with its own data readiness check. The component renders its skeleton when either condition is true:

```tsx
function Details({ data }: { data?: DetailsData }) {
  const inLoadingScope = useLoadingScope();

  if (inLoadingScope || !data) return <DetailsSkeleton />;
  return <DetailsContent data={data} />;
}
```

The hook does not initiate loading and does not inspect data. It only reports whether an ancestor has declared a loading scope.

### LoadingWhen

`LoadingWhen` switches children into loading mode without creating an element of its own when `label` is omitted.

```typescript
function LoadingWhen(props: {
  loading: boolean;
  label?: string;
  as?: ElementType;
  className?: string;
  children: ReactNode;
}): JSX.Element;
```

With no `label`, it provides `outer || loading` through the context and leaves the markup structurally bare. With a `label`, it delegates to `AnnouncedLoadingScope`, which supplies an accessible loading region and status announcement.

A component that already accepts a loading prop should pass that prop to `LoadingWhen` rather than being wrapped by a separate loading branch:

```tsx
function Panel({ data, loading = false }: { data?: PanelData; loading?: boolean }) {
  return (
    <LoadingWhen loading={loading} label="Loading panel">
      <PanelContent data={data} />
    </LoadingWhen>
  );
}
```

### AnnouncedLoadingScope

`AnnouncedLoadingScope` combines a `LoadingScope` region with one polite loading announcement.

```typescript
function AnnouncedLoadingScope(props: {
  label: string;
  status?: boolean;
  loading?: boolean;
  as?: ElementType;
  className?: string;
  children: ReactNode;
}): JSX.Element;
```

The status is rendered only when all of these conditions hold:

- `status` is not disabled.
- This scope's `loading` value is true.
- There is no active outer loading scope.

This prevents nested components from repeatedly announcing the same page-level loading state. Set `status` to false for an inline loading part that should not announce a separate region.

### InertWhileLoading

`InertWhileLoading` is the standard wrapper for static controls whose subject data is still loading.

```typescript
function InertWhileLoading(props: {
  loading?: boolean;
  className?: string;
  children: ReactNode;
}): JSX.Element;
```

It defaults to `loading: true`, renders a `span` wrapper, and applies `inert` and `aria-hidden` while loading. Its default class name is `inline-flex shrink-0`, which preserves the control's usual inline size. The wrapper remains mounted as loading changes, avoiding control remounts.

Use it for controls such as buttons, menu triggers, and toggles that are visually part of the loaded layout but must not act on unavailable data.

### LOADING_NOOP

`LOADING_NOOP` is a shared no-op handler for controls that must receive a handler while they are rendered inert.

```typescript
const LOADING_NOOP: () => void;
```

The handler itself does nothing. The control is made non-interactive by `InertWhileLoading`; this constant prevents each loading form from declaring a separate no-op function.

### LoadingStatus

`LoadingStatus` renders the module's accessible announcement primitive.

```typescript
function LoadingStatus(props: { label: string }): JSX.Element;
```

It uses a visually hidden `span` with `role="status"` and `aria-live="polite"`. The status is intended to be rendered beside, not inside, a loading region because the region is hidden from assistive technology while it is loading.

### loadingItemProps

`loadingItemProps` extracts only `data-*` props from an object.

```typescript
function loadingItemProps(props: object): {
  [key: `data-${string}`]: unknown;
};
```

This preserves list markers on skeleton items. A loaded row and its skeleton can therefore carry the same `data-loading-item` and related attributes, allowing a page-level height or item-count gate to treat both forms consistently.

```tsx
<RowSkeleton {...loadingItemProps(rowProps)} />
```

The function does not copy ordinary props, event handlers, class names, or framework-specific properties.

### LoadingItems

`LoadingItems` renders a caller-defined number of skeleton items and owns the React keys for those items.

```typescript
function LoadingItems(props: {
  count: number;
  children: (index: number) => ReactNode;
}): JSX.Element;
```

The caller supplies the count from the list's page size, limit, or declared typical item count. The callback receives each zero-based index, while `LoadingItems` supplies a `Fragment` key so callers do not write their own keys.

```tsx
<LoadingItems count={pageSize}>
  {() => <RowSkeleton data-loading-item />}
</LoadingItems>
```

`LoadingItems` does not calculate page size and does not fetch list data.

## Loading State Propagation

The effective state is the logical OR of the current scope and the local `loading` value. Consequently, a descendant cannot turn off an active ancestor scope.

```mermaid
flowchart TD
    Outer["Outer Scope"] --> OuterState{"Outer Loading?"}
    OuterState -->|"Yes"| EffectiveOn["Effective Loading: True"]
    OuterState -->|"No"| Inner["Inner Scope Loading Prop"]
    Inner --> InnerState{"Inner Loading?"}
    InnerState -->|"Yes"| EffectiveOn
    InnerState -->|"No"| EffectiveOff["Effective Loading: False"]
    EffectiveOn --> SkeletonPath["Render Component Skeletons"]
    EffectiveOff --> ContentPath["Render Loaded Content"]
```

This behavior makes page-level loading authoritative while allowing independent regions to load when no outer scope is active.

## Accessibility And Interaction Model

The module separates the visual loading region from its announcement:

1. `LoadingScope` marks the active region as busy when it is the scope that began loading.
2. The active region is hidden from assistive technology with `aria-hidden` and made inert.
3. `LoadingStatus` is placed outside that hidden region and announces the label politely.
4. Descendant announced scopes suppress their own status while an outer scope is active.
5. Static controls are wrapped with `InertWhileLoading` so they cannot act on incomplete data.

```mermaid
sequenceDiagram
    participant Page as Page
    participant Scope as LoadingScope
    participant ScreenReader as AssistiveTechnology
    participant Child as ChildComponent
    Page->>Scope: Set loading true
    Scope->>Child: Provide loading context
    Child->>Child: Render own skeleton
    Scope->>ScreenReader: Expose polite loading status
    Scope->>Child: Apply inert and aria-hidden to region
    Page->>Scope: Set loading false
    Scope->>Child: Preserve mounted tree and update context
    Child->>Child: Render loaded content
```

The module does not provide a timeout, retry action, error state, or cancellation mechanism. Those concerns remain with the owning page or data component.

## Typical Composition

A page can use a labelled outer region, component-owned skeletons, an inert action, and a list skeleton together:

```tsx
function ResultsPage({ loading, rows, pageSize }: ResultsPageProps) {
  return (
    <AnnouncedLoadingScope loading={loading} label="Loading results">
      <Toolbar>
        <InertWhileLoading loading={loading}>
          <Button onClick={loading ? LOADING_NOOP : openFilters}>Filters</Button>
        </InertWhileLoading>
      </Toolbar>
      {rows ? (
        rows.map((row) => <ResultRow key={row.id} row={row} />)
      ) : (
        <LoadingItems count={pageSize}>
          {() => <ResultRowSkeleton data-loading-item />}
        </LoadingItems>
      )}
    </AnnouncedLoadingScope>
  );
}
```

In a real data-reading row, `useLoadingScope` remains the authoritative page-level signal while the row also checks whether its own data exists:

```tsx
function ResultRow({ row }: { row?: Result }) {
  const inLoadingScope = useLoadingScope();

  if (inLoadingScope || !row) {
    return <ResultRowSkeleton {...loadingItemProps({ 'data-loading-item': true })} />;
  }

  return <ResultRowContent row={row} />;
}
```

## State And Rendering Invariants

The following invariants are important when extending or consuming the module:

- Keep loading decisions close to the component that owns the displayed read data.
- Do not fetch or write data from a skeleton path.
- Do not put invented data-dependent words in skeleton content.
- Keep skeleton layout and static copy aligned with the loaded component.
- Use one announced region for a page-level loading operation.
- Do not use a nested `loading={false}` value to bypass an active outer scope.
- Use `InertWhileLoading` for static controls rather than custom loading-only wrappers.
- Use `loadingItemProps` when a skeleton must preserve list `data-*` markers.
- Derive `LoadingItems.count` from the owning list configuration rather than hard-coding a new count in the loading utility.

## Dependency And Runtime Boundaries

Loading Scope Ui has a small runtime dependency surface:

- React supplies context, hooks, fragments, element types, and child rendering.
- The local `cn` utility combines conditional and caller-provided class names.
- The consuming frontend supplies data readiness, loading flags, skeleton components, and page structure.
- The `@flamingo-stack/openframe-frontend-core` package distributes the implementation to applications.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Core["Frontend Core Artifact"]
    Core --> Loading["Loading Scope Ui"]
    Loading --> React["React Context And Rendering"]
    Loading --> ClassNames["cn Class Utility"]
    App --> Data["Application Data State"]
    Data --> Loading
```

The module is therefore reusable across pages and data sources. It coordinates presentation and accessibility, but it intentionally does not prescribe the application's transport, cache, query library, error handling, or retry policy.

## Testing And Maintenance Guidance

Tests and reviews should verify behavior rather than implementation details:

- A scope defaults to loading and can be disabled with `loading={false}`.
- An active outer scope forces descendants into loading mode.
- A descendant cannot cancel the outer loading state.
- `aria-busy` appears only on the scope that begins loading.
- Loading regions receive `aria-hidden` and `inert` while active.
- A labelled region produces one polite status, while nested labelled regions remain silent.
- `LoadingWhen` without a label does not add an element of its own.
- `InertWhileLoading` keeps its wrapper and child mounted as loading changes.
- `loadingItemProps` returns only `data-*` entries.
- `LoadingItems` renders exactly `count` callback results with stable per-render keys.
- `LOADING_NOOP` never throws and never performs an action.

When changing the module, preserve the distinction between a loading region's hidden content and its externally visible status announcement. Changes that add nested announcements, remount content, or allow controls to operate against unavailable data weaken the module's core contract.
