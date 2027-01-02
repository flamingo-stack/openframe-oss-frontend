# Super User Banner View Ui

The Super User Banner View Ui module provides the persistent tenant-context banner shown when a super user is viewing data for a tenant other than the super tenant associated with the session. It is a props-only React client component from the OpenFrame Frontend Core library. The host application decides when the banner is mounted and which tenant name represents the current view.

The component deliberately reuses the shared Announcement Bar View layout. Its responsibility is to provide the super-user warning treatment, render the tenant identity, expose an optional environment label, and present a loading state while the tenant name is being resolved.

## Module Scope

The module contains one public contract and one component implementation:

- `SuperUserBannerViewProps` defines the tenant, environment, loading, and styling inputs.
- `SuperUserBannerView` renders the banner and combines explicit loading with the ambient loading scope.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this frontend. The source file is [super-user-banner-view.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/super-user-banner-view.tsx).

## Architectural Role

The banner sits at the presentation boundary between the host application and shared OpenFrame UI primitives. The host supplies context; the component applies the visual contract; shared primitives provide layout, loading, and semantic styling.

```mermaid
flowchart LR
    HostApp["Host application"] -->|"tenantName, environmentLabel, loading"| Banner["SuperUserBannerView"]
    LoadingScope["Loading scope"] -->|"ambient loading state"| Banner
    Banner --> Announcement["AnnouncementBarView"]
    Banner --> AlertIcon["AlertTriangleIcon"]
    Banner --> Skeleton["TextLineSkeleton"]
    Banner --> Tag["Tag"]
    Banner --> Styles["ODS utility classes"]
```

### Ownership Boundaries

The host application owns the session and view context:

- It determines whether the current session is a super-user session.
- It determines which tenant is currently being viewed.
- It supplies the tenant name rather than allowing the banner to infer it from the super tenant session identity.
- It decides whether an environment name is meaningful for the current host.

The module owns presentation behavior:

- It renders the warning icon and super-user access label.
- It displays the tenant name or an inline skeleton.
- It hides the environment chip below the medium breakpoint.
- It preserves the shared announcement-bar layout, truncation, and touch-width behavior.

## Public Contract

### `SuperUserBannerViewProps`

| Property | Type | Required | Behavior |
| --- | --- | --- | --- |
| `tenantName` | `string` | Yes | Name of the tenant whose data is currently on screen. This is not the super tenant associated with the session. |
| `environmentLabel` | `string` | No | Optional trailing environment label, such as `Production environment`. When omitted, no chip is rendered. |
| `loading` | `boolean` | No | Explicitly indicates that the tenant name is still loading. Defaults to inactive when omitted. |
| `className` | `string` | No | Additional classes applied to the announcement bar root. |

The contract intentionally does not include session identity, tenant lookup callbacks, navigation, dismissal handlers, or environment resolution logic. Those concerns remain with the host application.

## Rendering Structure

The component composes the following visual regions:

```mermaid
flowchart TD
    Root["Announcement bar root"] --> Adornment["Warning icon"]
    Root --> Title["Single-line title"]
    Root --> Environment["Optional environment chip"]
    Title --> Role["Super user access label"]
    Title --> Tenant["Tenant name or loading skeleton"]
```

### Root Bar

The root is an `AnnouncementBarView` configured to remain non-shrinking with `shrink-0`. It receives:

- An error-colored bottom border using `border-ods-error`.
- An error-secondary background using `bg-ods-error-secondary`.
- Primary text coloring using `text-ods-text-primary`.
- Caller-provided classes through `className`.

The content receives a system spacing gap, medium vertical padding, and medium left padding. The shared announcement bar controls the underlying slot layout.

### Warning Adornment

`AlertTriangleIcon` is rendered at the beginning of the bar with a fixed size and error color. It is marked `aria-hidden="true"` because the adjacent text communicates the warning to assistive technology.

### Title And Tenant Identity

The title is a paragraph with:

- No bottom margin.
- Minimum width of zero so it can participate in flex truncation.
- A maximum width of the available container.
- The `text-h4` typography scale.
- Single-line truncation through `truncate`.

The role label, `Super user access:`, uses the error text color. The tenant name follows it in the primary text color. This makes the access mode visually distinct while keeping the tenant identity as the main contextual value.

### Environment Chip

When `environmentLabel` is truthy, the component renders a critical `Tag` with uppercase text. The chip is hidden below the `md` breakpoint. This responsive behavior gives the tenant name priority on narrow screens, where the environment chip could otherwise consume the space needed for the main identity.

## Loading Behavior

The component has two loading inputs that are intentionally combined into one rendering decision:

```mermaid
flowchart TD
    PropLoading["Explicit loading prop"] --> Combine["Combine loading signals"]
    ScopeLoading["Loading scope"] --> Combine
    Combine --> Decision{{"Either signal active?"}}
    Decision -->|"Yes"| SkeletonState["Render tenant-name skeleton"]
    Decision -->|"No"| ReadyState["Render tenant name"]
```

The effective state is active when either `useLoadingScope()` returns a truthy value or the `loading` prop is truthy. This means a parent loading scope can control the banner without requiring every call site to thread a prop, while a local caller can explicitly request the same state.

Only the tenant value is treated as asynchronous. The surrounding strip, warning icon, role label, and layout remain visible while the tenant name is loading. The loading placeholder is an inline `TextLineSkeleton` with inherited typography, an inline-flex layout, a fixed width of `w-32`, and bottom alignment.

## Runtime Data Flow

```mermaid
sequenceDiagram
    participant Host as Host application
    participant Banner as SuperUserBannerView
    participant Scope as Loading scope
    participant Bar as AnnouncementBarView
    participant User as User

    Host->>Banner: Provide tenant and optional environment
    Scope-->>Banner: Report ambient loading state
    Banner->>Banner: Combine scope and prop loading
    Banner->>Bar: Render warning strip and content slots
    alt Tenant name is loading
        Bar-->>User: Show warning copy and inline tenant skeleton
    else Tenant name is ready
        Bar-->>User: Show warning copy and tenant name
    end
    opt Environment label is provided and viewport is medium or wider
        Bar-->>User: Show critical environment tag
    end
```

## Interaction And Responsive Behavior

This module is intentionally static. It does not handle clicks, navigation, dismissal, data fetching, or tenant switching. Its interaction model is therefore defined by layout and viewport behavior rather than event handlers.

1. The host mounts the component when the user is acting as a super user over another tenant.
2. The banner always identifies the access mode and the tenant context.
3. The tenant text remains on one line and truncates when the available width is insufficient.
4. The environment chip appears only when an environment label exists and the viewport reaches the `md` breakpoint.
5. The banner remains visible while the tenant name is loading, replacing only the tenant value with a skeleton.

```mermaid
flowchart TD
    Mount["Host mounts banner"] --> Context["Render super-user access context"]
    Context --> Width{{"Viewport is medium or wider?"}}
    Width -->|"Yes"| ChipVisible["Environment chip may be visible"]
    Width -->|"No"| ChipHidden["Environment chip hidden"]
    Context --> TenantWidth["Tenant text uses truncation"]
    TenantWidth --> Stable["Banner preserves one-line layout"]
```

## Accessibility Characteristics

The implementation supports accessible presentation through its composed primitives and explicit icon handling:

- The warning icon is hidden from assistive technology because it is decorative relative to the text warning.
- The tenant identity is rendered as text rather than embedded in an image or icon.
- The loading placeholder inherits the title typography and occupies the tenant-value position, preserving the structure of the message during loading.
- The banner has no interactive controls, so it does not introduce focusable elements or keyboard actions.

The host remains responsible for ensuring that the supplied tenant name is meaningful and does not expose a sensitive or incorrect tenant context.

## Styling And Design Tokens

The component uses shared OpenFrame Design System utility tokens rather than introducing local color values:

| Concern | Applied styling |
| --- | --- |
| Warning boundary | `border-ods-error` |
| Warning surface | `bg-ods-error-secondary` |
| Primary content | `text-ods-text-primary` |
| Warning role text | `text-ods-error` |
| Layout spacing | System spacing variables for the gap and padding |
| Tenant typography | `text-h4` |
| Environment severity | `Tag variant="critical"` |

This approach keeps the banner visually consistent with the shared announcement-bar family while making the elevated access context unmistakable.

## Integration Guidance

A host should provide the tenant currently represented by the page, not the identity of the super tenant that authenticated the session. A conceptual integration has the following responsibilities:

```typescript
<SuperUserBannerView
  tenantName={currentTenant.name}
  environmentLabel={environmentName}
  loading={isTenantLoading}
/>
```

The example describes the component contract; the host must adapt the values to its own state model. In particular:

- Do not substitute the super-user session tenant for `tenantName`.
- Omit `environmentLabel` when the host has no environment name to display.
- Use `loading` when tenant resolution is local to the host, or rely on the surrounding loading scope when that scope already represents the operation.
- Pass `className` only for host-level layout adjustments that should be layered over the module's baseline treatment.

## Failure And Edge Cases

- **Empty tenant name:** The component accepts a string and does not validate or replace an empty value. The host should avoid mounting the banner with an unknown tenant identity unless the loading state is active.
- **Missing environment label:** The end slot is omitted, so the announcement bar ends after the tenant text.
- **Narrow viewport:** The environment chip is hidden below `md`; tenant text remains the primary content and is truncated when necessary.
- **Loading scope active:** The scope takes effect even when `loading` is false or omitted.
- **Both loading signals active:** The result is still one skeleton; the signals are not rendered separately.
- **Caller styling:** Additional classes are merged with the baseline root classes through the shared `cn` utility.

## Dependency Summary

```mermaid
flowchart LR
    Banner["SuperUserBannerView"] --> Cn["cn utility"]
    Banner --> Announcement["AnnouncementBarView"]
    Banner --> Scope["useLoadingScope"]
    Banner --> Icon["AlertTriangleIcon"]
    Banner --> Loading["TextLineSkeleton"]
    Banner --> Chip["Tag"]
```

The module has no direct application-service dependency and no network behavior. Its runtime behavior is determined by props, the ambient loading scope, and the shared UI primitives supplied by OpenFrame Frontend Core.

## Maintenance Notes

When changing this module, preserve the following invariants:

- Keep the tenant context explicit and distinct from the super tenant session identity.
- Keep loading scoped to the tenant value so the warning context does not disappear during data resolution.
- Preserve one-line truncation so the banner remains compact across page layouts.
- Preserve the responsive hiding of the environment chip unless the product design intentionally changes the priority of tenant identity.
- Prefer existing shared primitives and ODS tokens over bespoke banner layout or color definitions.
