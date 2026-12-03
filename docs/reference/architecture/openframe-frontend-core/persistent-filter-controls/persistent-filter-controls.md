# Persistent Filter Controls

The Persistent Filter Controls module provides loading-aware wrappers for search fields, desktop filter sidebars, and mobile filter dropdowns. Its central component keeps controls in the document flow while content is loading, communicates busy state to assistive technology, and applies consistent visual feedback. The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by the OpenFrame frontend application.

Source implementation: [persistent-filter-controls.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/persistent-filter-controls.tsx)

## Purpose And Scope

Filter controls commonly remain visible while a filtered result set is being fetched. Removing or replacing those controls during the request can cause layout shifts, hide the active filter context, and make it difficult for users to understand why a result list is changing. Persistent Filter Controls addresses that presentation problem with a small composition layer:

- `PersistentFilterControls` supplies the shared loading behavior.
- `PersistentSearchContainer` keeps search interaction available while results load.
- `PersistentSidebar` provides desktop positioning and stronger loading dimming.
- `PersistentMobileDropdown` provides mobile-only layout behavior and moderate loading dimming.

The module does not fetch data, own filter values, debounce input, or decide when loading starts. The consuming page owns those responsibilities and passes the resulting loading state into the wrappers.

## Architecture Overview

The module is a stateless React composition layer. The consuming page supplies the current loading state and child controls; the wrappers render a semantic region, visual state, and the supplied controls.

```mermaid
flowchart TD
    Consumer["Feature page or list view"] --> State["Consumer-owned loading state"]
    State --> Controls["PersistentFilterControls"]
    Controls --> Search["PersistentSearchContainer"]
    Controls --> Sidebar["PersistentSidebar"]
    Controls --> Mobile["PersistentMobileDropdown"]
    Search --> ChildSearch["Search control children"]
    Sidebar --> ChildSidebar["Desktop filter children"]
    Mobile --> ChildMobile["Mobile filter children"]
    Controls --> Utility["cn utility"]
```

### Module Boundaries

| Concern | Owner | Behavior |
| --- | --- | --- |
| Loading state | Consuming feature | Computes whether a request is active and passes `isLoading`. |
| Filter and search values | Consuming feature | Owns state, query parameters, and change handlers for the child controls. |
| Persistent loading presentation | `PersistentFilterControls` | Applies opacity, transition timing, busy semantics, and optional pointer blocking. |
| Responsive presentation | Specialized wrappers | Adds desktop sticky or mobile visibility classes. |
| Class composition | `cn` utility imported by the source file | Combines base, conditional, and caller-provided classes. |
| Data retrieval | Outside this module | Fetching and result rendering are not implemented here. |

## Component Relationships

All four exports are in one source file. The three specialized wrappers delegate to `PersistentFilterControls`, so changes to shared loading semantics propagate consistently across search, sidebar, and mobile surfaces.

```mermaid
flowchart LR
    Base["PersistentFilterControls"] --> Search["PersistentSearchContainer"]
    Base --> Sidebar["PersistentSidebar"]
    Base --> Mobile["PersistentMobileDropdown"]
    Search --> SearchBehavior["Interaction remains available"]
    Sidebar --> DesktopBehavior["Sticky desktop sidebar"]
    Mobile --> MobileBehavior["Mobile-only dropdown surface"]
```

### `PersistentFilterControls`

`PersistentFilterControls` accepts the shared behavior options:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `isLoading` | `boolean` | Required | Determines whether the region is busy. |
| `children` | `ReactNode` | Required | Filter or search controls to keep rendered. |
| `className` | `string` | `undefined` | Additional classes on the outer region. |
| `disabledOpacity` | `number` | `0.6` | Outer opacity while loading. The implementation does not clamp this value, despite the intent that it represent a value from `0` to `1`. |
| `transitionDuration` | `number` | `300` | Transition duration in milliseconds. It is written to both wrapper styles as an `ms` value. |
| `preventInteraction` | `boolean` | `true` | When loading, adds `pointer-events-none` to the outer wrapper. |

The component renders two nested regions:

1. An outer `div` with relative positioning, transition styling, loading opacity, busy semantics, and the caller's class name.
2. An inner `div` with matching transition timing and a `cursor-not-allowed` class while loading, containing the supplied children.

When loading, it also renders a visually hidden status region with a polite live announcement: “Filters temporarily disabled while loading content”.

### `PersistentSearchContainer`

`PersistentSearchContainer` is a focused search wrapper. It delegates to the base component with `preventInteraction={false}`. Search remains pointer-interactive during loading while the base opacity and busy-state presentation still apply. This supports continued refinement of a query while the current result request is in flight.

### `PersistentSidebar`

`PersistentSidebar` is intended for desktop filter controls. It delegates with `disabledOpacity={0.5}` and adds `content-lg:sticky content-lg:top-20`. The sidebar is therefore visually dimmed more strongly than the base default and becomes sticky at the large-content breakpoint. Caller classes are merged with these defaults.

### `PersistentMobileDropdown`

`PersistentMobileDropdown` is intended for the mobile filter surface. It delegates with `disabledOpacity={0.7}` and adds `content-lg:hidden`, keeping the wrapper visible below the large-content breakpoint and hidden at that breakpoint and above. Pointer interaction remains blocked while loading because this wrapper keeps the base default of `preventInteraction={true}`.

## Loading State Flow

The module reacts synchronously to the `isLoading` value supplied by its parent. It does not create an independent loading state or perform an asynchronous operation.

```mermaid
sequenceDiagram
    participant Page as Feature page
    participant Wrapper as PersistentFilterControls
    participant User as User
    participant Assistive as Assistive technology

    Page->>Wrapper: Render with isLoading true
    Wrapper->>Wrapper: Set opacity and transition duration
    Wrapper->>Wrapper: Set aria-busy and data-loading
    Wrapper->>Assistive: Announce loading status politely
    Wrapper-->>User: Keep controls mounted with loading styling
    User->>Wrapper: Attempt pointer interaction
    Wrapper-->>User: Block pointer events when configured
    Page->>Wrapper: Render with isLoading false
    Wrapper->>Wrapper: Restore opacity and cursor styling
    Wrapper-->>User: Return to normal interaction state
```

### State Behavior

| Loading state | Outer opacity | Pointer behavior | Cursor behavior | Accessibility state |
| --- | --- | --- | --- | --- |
| `false` | `1` | Normal | No loading cursor class | `aria-busy="false"`, `data-loading="false"` |
| `true`, interaction prevented | `disabledOpacity` | Pointer events blocked | `cursor-not-allowed` on inner wrapper | `aria-busy="true"`, `data-loading="true"`, polite status announcement |
| `true`, interaction allowed | `disabledOpacity` | Pointer events remain available | `cursor-not-allowed` on inner wrapper | Same busy and announcement semantics |

The `data-loading` attribute is also useful for integration tests and consumer styling because it exposes the state without requiring a component-specific class name.

## Rendering And Interaction Model

The component deliberately keeps `children` mounted in both loading and idle states. This provides persistence of layout and preserves the current filter UI while the result area updates. The visual state is applied around the controls rather than by modifying the controls themselves.

```mermaid
flowchart TD
    Input["isLoading prop"] --> Decision{{"Loading?"}}
    Decision -->|"No"| Enabled["Opacity 1 and normal pointer behavior"]
    Decision -->|"Yes"| Dim["Apply disabled opacity"]
    Dim --> Busy["Set aria-busy and data-loading"]
    Busy --> Announcement["Render polite status announcement"]
    Busy --> Interaction{{"preventInteraction?"}}
    Interaction -->|"Yes"| Block["Add pointer-events-none"]
    Interaction -->|"No"| Keep["Keep pointer interaction available"]
    Enabled --> Render["Render children"]
    Block --> Render
    Keep --> Render
```

### Interaction Details

- `preventInteraction` controls pointer events at the outer wrapper. It does not remove children from the tree.
- `PersistentSearchContainer` explicitly opts out of pointer blocking so users can continue entering search text.
- The base component uses `aria-busy` on the region rather than adding native `disabled` attributes to arbitrary child controls.
- The live status message is visually hidden with `sr-only` and uses `role="status"` plus `aria-live="polite"`.
- The implementation does not expose a ref, context, event callback, or loading completion callback.
- Keyboard behavior is not independently managed by this module. Consumers should verify keyboard behavior for the specific child controls, especially when `preventInteraction` is enabled.

## Responsive Composition

The specialized wrappers combine shared loading semantics with layout classes. The module itself does not inspect viewport dimensions; responsive behavior is delegated to the CSS classes applied by the consumer's styling system.

```mermaid
flowchart TD
    Surface["Filter surface"] --> Breakpoint{{"Large-content breakpoint?"}}
    Breakpoint -->|"Below"| Mobile["PersistentMobileDropdown visible"]
    Breakpoint -->|"At or above"| Desktop["PersistentSidebar visible and sticky"]
    Desktop --> Search["PersistentSearchContainer can remain available"]
    Mobile --> Loading["Mobile wrapper uses loading presentation"]
    Desktop --> Loading
```

## Typical Usage

A consumer composes the wrappers around already-existing controls and derives `isLoading` from its own data request.

```tsx
<PersistentFilterControls isLoading={isLoadingResults}>
  <SearchContainer />
  <CategoryFilterSidebar />
  <MobileDropdown />
</PersistentFilterControls>
```

For the specialized surfaces:

```tsx
<PersistentSearchContainer isLoading={isLoadingResults}>
  <SearchContainer />
</PersistentSearchContainer>

<PersistentSidebar isLoading={isLoadingResults}>
  <CategoryFilterSidebar />
</PersistentSidebar>

<PersistentMobileDropdown isLoading={isLoadingResults}>
  <MobileDropdown />
</PersistentMobileDropdown>
```

The examples show composition only. The names of the child controls are illustrative and are not exports from this module.

## Integration Guidance

### Choosing A Wrapper

- Use `PersistentFilterControls` when one loading policy should govern a group of heterogeneous filter controls.
- Use `PersistentSearchContainer` when search must remain interactive while results refresh.
- Use `PersistentSidebar` for a desktop filter column that should remain visible during scrolling.
- Use `PersistentMobileDropdown` for the mobile alternative to the desktop sidebar.

### Managing Loading State

Pass the loading state that represents the result set controlled by the wrapped filters. Avoid coupling the wrapper to unrelated requests, because unrelated loading will dim or block controls unnecessarily.

When multiple requests contribute to the same visible result set, the consumer should combine them into one boolean before rendering the wrapper. The module does not define whether loading is derived from one request, several requests, or a cache refresh.

### Styling And Transitions

`transitionDuration` is used for both the outer opacity transition and the inner cursor-related transition styling. If a consumer supplies a custom duration, use a non-negative millisecond value appropriate for the surrounding interface. `disabledOpacity` should remain within the intended `0` to `1` range because the component passes it directly to the inline style.

Caller classes are merged through `cn`. For specialized wrappers, the responsive or sticky defaults are passed together with the caller's classes, allowing the consumer to extend the surface without replacing the module's intended layout behavior.

## Accessibility Considerations

The module communicates loading at the container level:

- The region has the accessible label `Filter controls`.
- `aria-busy` reflects the current `isLoading` value.
- A polite status announcement explains why controls appear temporarily disabled.
- Controls remain mounted, which avoids replacing the accessible subtree during a request.

The module does not automatically set `disabled` on buttons, inputs, or custom controls. It also does not manage focus. Consumers should test the final composition with keyboard and screen-reader workflows, particularly when pointer events are blocked and when child controls have their own loading or disabled behavior.

## Testing Considerations

Tests for consumers or the library should verify behavior rather than implementation details alone:

1. The wrapper renders its children in both loading and idle states.
2. Loading sets `aria-busy="true"` and `data-loading="true"`.
3. Idle state restores `aria-busy="false"`, `data-loading="false"`, and full opacity.
4. The loading status announcement is present only while loading.
5. The base wrapper blocks pointer events by default while loading.
6. `PersistentSearchContainer` keeps pointer interaction enabled while loading.
7. `PersistentSidebar` applies the desktop sticky classes and `0.5` loading opacity.
8. `PersistentMobileDropdown` applies the mobile visibility class and `0.7` loading opacity.
9. Caller-provided classes are preserved.
10. Custom transition duration is reflected in both rendered style objects.

## Dependency And Delivery Context

Persistent Filter Controls is implemented in the shared OpenFrame frontend core library rather than in this application's local feature directories. The frontend consumes the library artifact through its pinned package preview version. At runtime, the application receives these wrappers as part of that shared library and supplies application-specific children and loading state.

```mermaid
flowchart LR
    App["OpenFrame frontend application"] -->|"Consumes shared package"| Library["openframe-frontend-core"]
    Library --> Module["Persistent Filter Controls"]
    Module --> Css["Consumer styling system"]
    Module --> React["React rendering"]
```

The module has no network, storage, router, GraphQL, or NATS dependency of its own. Any data, URL state, pagination, or filter logic visible around it belongs to the consuming feature or to other shared modules.

## Source Reference

The authoritative implementation is maintained in the OpenFrame OSS Library repository:

- [Persistent Filter Controls source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/persistent-filter-controls.tsx)

This documentation describes the four exports present in that file: `PersistentFilterControls`, `PersistentSearchContainer`, `PersistentSidebar`, and `PersistentMobileDropdown`.
