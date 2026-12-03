# Log Severity Dot

The Log Severity Dot module provides a compact visual indicator for the severity of a log entry. It is implemented by the shared `@flamingo-stack/openframe-frontend-core` library and is consumed by OpenFrame frontend applications as a reusable React client component.

The component renders a colored circular dot for a loaded log severity and a circular skeleton placeholder while log data is unavailable or a surrounding loading scope is active. It also exposes an accessible severity label for the loaded state.

## Purpose and Scope

The Log Severity Dot module centralizes three presentation concerns:

- Mapping a log severity to its display color.
- Providing consistent small, medium, and large dimensions.
- Switching between loaded and loading presentations without requiring callers to implement conditional rendering.

The module is intentionally presentational. It does not retrieve log data, subscribe to updates, or decide which severity a log entry should have. Those responsibilities belong to the logs feature and its data model. The component receives the already-resolved severity through its props.

## Ownership and Source

The implementation belongs to the `openframe-oss-lib` repository, in the `@flamingo-stack/openframe-frontend-core` artifact. The source file is [log-severity-dot.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/log-severity-dot.tsx).

The component's severity types, labels, and colors are defined by the shared logs types module in the same library. This keeps the visual component aligned with other log-list and log-table consumers.

## Architecture Overview

The module has one public component and several shared dependencies. `LogSeverityDot` owns the state decision and layout frame. Severity metadata supplies the label and color, while shared loading and class-name utilities provide consistent behavior with the rest of the design system.

```mermaid
flowchart LR
    Caller["Logs Feature or Table"] --> Dot["LogSeverityDot"]
    Dot --> Decision["Loading Decision"]
    Decision --> Loaded["Loaded Dot"]
    Decision --> Skeleton["Circular Skeleton"]
    Metadata["Log Severity Metadata"] --> Loaded
    LoadingScope["Loading Scope Context"] --> Decision
    Unified["UnifiedSkeleton"] --> Skeleton
    ClassNames["cn Class Utility"] --> Loaded
    ClassNames --> Skeleton
```

### Module Boundaries

| Boundary | Responsibility |
| --- | --- |
| `LogSeverityDot` | Accepts props, chooses the loaded or loading presentation, forwards the loaded-state ref, and applies accessibility metadata. |
| Log severity types | Defines the accepted severity values and the `LogSeverityDotProps` contract. |
| Severity metadata | Maps each severity to a human-readable label and CSS color value. |
| `useLoadingScope` | Reports whether an ancestor loading scope is active. |
| `UnifiedSkeleton` | Renders the shared circular loading placeholder. |
| `cn` | Combines and merges caller-provided and component-owned utility classes. |

## Component API

### `LogSeverityDot`

`LogSeverityDot` is a `forwardRef` React component with the following prop contract:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `severity` | `LogSeverity` when loaded | None | Selects the label and color for the dot. The supported values represented by the metadata are `DEBUG`, `INFO`, `WARNING`, `ERROR`, and `CRITICAL`. |
| `loading` | `boolean` in the loaded union, or required `true` when severity is absent | `false` when omitted | Explicitly requests the loading presentation. The type contract prevents an absent severity from being used without `loading: true`. |
| `size` | `'sm' \| 'md' \| 'lg'` | `'md'` | Selects the outer frame and inner dot dimensions. |
| `className` | `string` | None | Adds classes to the outer frame in either presentation. |
| `ref` | `React.Ref<HTMLDivElement>` | None | Targets the loaded-state outer `div`. The skeleton branch does not attach this ref because it renders a `span` frame instead. |

The prop type is a discriminated union:

- Loaded form: `{ severity: LogSeverity; loading?: boolean }`.
- Loading form without a severity: `{ severity?: undefined; loading: true }`.

This makes the empty-data state explicit at the call site and avoids treating an unknown severity as a loaded value.

### Size Behavior

The component uses paired dimensions for the outer frame and the inner dot:

| Size | Outer frame | Inner dot |
| --- | --- | --- |
| `sm` | `w-4 h-4` | `w-2 h-2` |
| `md` | `w-6 h-6` | `w-3 h-3` |
| `lg` | `w-8 h-8` | `w-4 h-4` |

The shared frame classes are `relative flex shrink-0 items-center justify-center`. This centers the dot, prevents the indicator from shrinking in flex layouts, and gives callers a stable box for each size.

## Severity Presentation

Loaded dots use metadata from `LOG_SEVERITY_COLORS` and `LOG_SEVERITY_LABELS`:

| Severity | Accessible Label | Color |
| --- | --- | --- |
| `DEBUG` | `Debug severity` | `#888888` |
| `INFO` | `Info severity` | `#888888` |
| `WARNING` | `Warning severity` | `#e1b32f` |
| `ERROR` | `Error severity` | `#f36666` |
| `CRITICAL` | `Critical severity` | `#b43b3b` |

The inner loaded element receives `rounded-full` and the size-specific dot class. Its `backgroundColor` is assigned through an inline style, so the severity color is data-driven rather than encoded as a Tailwind class.

## Rendering and State Flow

The component has one state switch. It renders the skeleton whenever any of the following is true:

1. `useLoadingScope()` returns `true`.
2. The caller passes `loading` as `true`.
3. `severity` is absent.

Otherwise, it renders the loaded dot.

```mermaid
flowchart TD
    Start["Render LogSeverityDot"] --> Scope["Loading Scope Active?"]
    Scope -->|"Yes"| Skeleton["Render Circular Skeleton"]
    Scope -->|"No"| Explicit["Explicit Loading Requested?"]
    Explicit -->|"Yes"| Skeleton
    Explicit -->|"No"| Severity["Severity Present?"]
    Severity -->|"No"| Skeleton
    Severity -->|"Yes"| Dot["Render Colored Severity Dot"]
    Skeleton --> Hidden["Decorative Loading Frame"]
    Dot --> Label["Expose Severity Aria Label"]
```

### Loaded State

In the loaded state, the component renders:

- An outer `div` with the shared frame and size classes.
- An `aria-label` in the form `"<Label> severity"`.
- An inner `div` with a circular shape and severity-specific background color.
- The forwarded `HTMLDivElement` ref on the outer `div`.

The component does not add visible text. The accessible label gives assistive technology the semantic meaning that the color alone cannot provide.

### Loading State

In the loading state, `LogSeverityDot` delegates to `LogSeverityDotSkeleton`, which renders:

- An outer `span` with the same frame and size classes.
- `aria-hidden` on the frame.
- A `UnifiedSkeleton` with `variant="circular"` and the matching inner-dot dimensions.

The skeleton intentionally uses the same geometry as the loaded dot. This prevents layout shifts while a log row transitions from loading to loaded content.

## Data Flow

Severity data enters the component from a logs consumer. The component performs no network or persistence operation; it only transforms the value into presentation metadata.

```mermaid
sequenceDiagram
    participant Consumer as Logs Consumer
    participant Dot as LogSeverityDot
    participant Metadata as Severity Metadata
    participant UI as Rendered UI
    Consumer->>Dot: Pass severity, size, and loading props
    Dot->>Dot: Read loading scope
    Dot->>Metadata: Read label and color for severity
    Metadata-->>Dot: Return label and color
    Dot->>UI: Render frame and colored circular dot
    UI-->>Consumer: Display accessible severity indicator
```

If loading is active, the metadata lookup is not needed for the rendered branch. The component instead produces the skeleton representation immediately.

## Loading Scope Integration

`useLoadingScope` reads a context value supplied by an ancestor loading boundary. This allows a parent feature to place an entire log row or panel into a loading state without individually coordinating every `LogSeverityDot` instance.

The precedence is intentionally simple: an active loading scope wins over the local `loading` value and the supplied severity. As a result, a dot cannot display stale severity colors while its surrounding data region is marked as loading.

`UnifiedSkeleton` supplies the shared loading surface and circular shape. Because the component passes the size-specific class directly, the skeleton's default circular dimensions are overridden by the dot's intended geometry.

## Styling and Layout Details

The component defines three internal style constants:

- `SEVERITY_BOX_CLASS` maps each size to the outer box dimensions.
- `SEVERITY_DOT_CLASS` maps each size to the inner dot dimensions.
- `SEVERITY_FRAME_CLASS` provides positioning, flex centering, and shrink prevention.

The `cn` utility combines these classes with `className`. This permits consumers to add layout or spacing classes while allowing the shared class-merging behavior to resolve conflicting utility classes.

The dot uses a fixed inline color and a circular shape rather than a border or text glyph. This keeps the component compact enough for log tables, lists, drawers, and detail views.

## Accessibility Behavior

The loaded presentation includes an `aria-label` derived from the severity label. For example, an `ERROR` severity is announced as `Error severity`.

The loading presentation is marked `aria-hidden` because it is decorative and does not communicate a resolved severity. A parent loading region can provide the single loading announcement for the larger content area instead of causing each dot to announce independently.

The visual color should not be treated as the only source of meaning. Consumers should keep the associated log text, row context, or other severity representation available to users who cannot distinguish the colors.

## Integration Example

A logs table can pass a resolved severity directly and let the component manage the loading transition:

```tsx
<LogSeverityDot severity={entry.severity} size="sm" />
```

When the row has no severity yet, the type-safe loading form makes the intended state explicit:

```tsx
<LogSeverityDot loading size="sm" />
```

A caller can also request a local loading state while retaining a previously resolved severity:

```tsx
<LogSeverityDot severity={entry.severity} loading size="md" />
```

In all three cases, the component preserves the selected outer geometry and applies the appropriate loaded or skeleton inner element.

## Operational Characteristics

- **Rendering model:** Client-side React component, marked with `'use client'`.
- **External effects:** None. The component has no data fetching, timers, subscriptions, or event handlers.
- **State:** Derived entirely from props and the loading-scope context.
- **Theming:** Severity colors are fixed metadata values supplied by the shared library.
- **Layout stability:** Loaded and loading branches use the same size maps and frame geometry.
- **Ref behavior:** The forwarded ref is available only for the loaded outer `div`.
- **Display name:** `LogSeverityDot`, which helps React DevTools identify the component.

## Maintenance Guidance

When changing this module, preserve the relationship between outer-box and inner-dot size maps. Updating only one map can cause the loaded and loading presentations to diverge.

Keep severity labels and colors in the shared logs types module rather than duplicating them in the component. That ensures other log presentations use the same vocabulary and palette.

When changing the loading branch, retain the decorative accessibility behavior unless the skeleton begins conveying additional status itself. Loading announcements should remain coordinated by the parent loading region.

For implementation details, consult the verified [source file in `openframe-oss-lib`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/log-severity-dot.tsx).
