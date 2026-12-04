# User Display

The User Display module provides a reusable horizontal identity row for presenting a person's avatar, name, and optional secondary text. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and consumed by applications in this repository through that library.

The component standardizes identity presentation across compact overlays and regular application content while preserving a matching loading state for asynchronous page or section reads.

## Purpose and Scope

User Display is responsible for:

- Rendering an avatar with a name fallback when no usable image is available.
- Displaying an optional subtitle, such as a relative timestamp.
- Supporting square or round avatar treatments.
- Supporting regular and compact typography.
- Resolving avatar URLs through the shared image-proxy hook.
- Replacing the complete row with an avatar-and-text skeleton while the surrounding loading scope is active.

It does not fetch user records, own user state, or perform navigation. Callers provide the display data through component properties.

## Architecture Overview

User Display is a presentational component with a small rendering pipeline. It delegates image URL handling, avatar rendering, loading-state detection, skeleton text, and class-name composition to shared library primitives.

```mermaid
flowchart LR
    Caller["Feature or Page Caller"] --> UserDisplay["UserDisplay"]
    UserDisplay --> ImageHook["useProxiedImageUrl"]
    UserDisplay --> LoadingScope["useLoadingScope"]
    UserDisplay --> Avatar["SquareAvatar"]
    UserDisplay --> Skeleton["UserDisplaySkeleton"]
    Skeleton --> AvatarLoading["SquareAvatar loading"]
    Skeleton --> TextSkeleton["TextLineSkeleton"]
    UserDisplay --> ClassNames["cn"]
```

The implementation is located in the shared library source file [user-display.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/user-display.tsx).

## Component Structure

The module contains one exported component and one private skeleton component:

| Component | Visibility | Responsibility |
| --- | --- | --- |
| `UserDisplay` | Exported | Renders the loaded avatar-and-text row or selects the loading representation. |
| `UserDisplaySkeleton` | Private | Mirrors the row geometry with a loading avatar and one or two text bars. |

Two shared layout constants keep the loaded and loading versions aligned:

- `USER_ROW_CLASS` establishes a horizontal flex row with centered items, a minimum-width constraint, and a small gap.
- `USER_TEXT_CLASS` allows the text region to shrink while preserving the avatar's space.

## Rendering Flow

The component first resolves the optional avatar URL, then checks whether its surrounding loading scope is active. The loading check determines which complete row representation is returned.

```mermaid
flowchart TD
    Start["Receive UserDisplay properties"] --> Resolve["Resolve avatar URL with useProxiedImageUrl"]
    Resolve --> Loading{{"Loading scope active?"}}
    Loading -->|"Yes"| Skeleton["Render UserDisplaySkeleton"]
    Loading -->|"No"| AvatarRow["Render avatar-and-text row"]
    Skeleton --> LoadingAvatar["Render loading SquareAvatar"]
    Skeleton --> LoadingText["Render name skeleton and optional subtitle skeleton"]
    AvatarRow --> LoadedAvatar["Render SquareAvatar with proxied source or name fallback"]
    AvatarRow --> Name["Render truncated name"]
    AvatarRow --> Subtitle{{"Subtitle is truthy?"}}
    Subtitle -->|"Yes"| Secondary["Render truncated secondary text"]
    Subtitle -->|"No"| Complete["Finish row"]
    LoadedAvatar --> Complete
    Name --> Complete
    Secondary --> Complete
    LoadingText --> Complete
```

### Loaded State

In the loaded state, `UserDisplay` renders:

1. A `SquareAvatar` using the proxied avatar source when one resolves.
2. The supplied `name` as both visible text and the avatar fallback and accessible alternative text.
3. An optional subtitle beneath the name.
4. A text size selected by `compact`:
   - Compact mode uses the `text-h6` name style.
   - Regular mode uses the `text-h4` name style.
5. A secondary line using `text-h6` and the secondary text color when `subtitle` is truthy.

Both text lines use truncation classes. The text container is allowed to shrink so long names or subtitles do not force the row beyond its available width.

### Loading State

When `useLoadingScope()` reports an active loading scope, the component returns `UserDisplaySkeleton` instead of the loaded row. The skeleton preserves the same horizontal layout and avatar dimensions:

- The avatar is rendered in loading mode with the requested `size` and `shape`.
- The name bar uses the compact or regular text-line type.
- The name bar has a fixed `w-28` width.
- A second `w-16` text bar is rendered when the `subtitle` property is defined.
- The skeleton row is marked `aria-hidden` because it is visual loading content rather than user information.

The loading branch is selected after `useProxiedImageUrl` is called, so the hook remains part of the component's consistent hook execution path.

## Component Properties

`UserDisplayProps` defines the following inputs:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` | Required | The person's visible name, avatar fallback text, and avatar alternative text. |
| `avatarUrl` | `string \| null` | None | Optional avatar image URL. It is passed through `useProxiedImageUrl`. |
| `subtitle` | `string \| null` | None | Optional secondary text, such as a relative timestamp. |
| `size` | `number` | `32` | Avatar size in pixels. The same size is used in loaded and loading states. |
| `shape` | `'square' \| 'round'` | `'square'` | Avatar corner treatment forwarded to `SquareAvatar`. |
| `compact` | `boolean` | `false` | Uses the denser name typography intended for compact rows and overlays. |
| `className` | `string` | None | Additional classes applied to the outer row in either state. |

The private skeleton accepts the same visual properties plus a boolean `subtitle` flag. That flag controls whether the skeleton reserves a second text line.

## Data and Presentation Flow

The component does not transform a user object into display data. The caller supplies already-selected values. Only the avatar source is adapted for presentation by the image-proxy hook.

```mermaid
sequenceDiagram
    participant Caller as "Caller"
    participant Display as "UserDisplay"
    participant Proxy as "useProxiedImageUrl"
    participant Scope as "useLoadingScope"
    participant View as "SquareAvatar and text"

    Caller->>Display: "Pass name, avatarUrl, subtitle, and visual options"
    Display->>Proxy: "Resolve avatarUrl"
    Proxy-->>Display: "Return proxied or empty source"
    Display->>Scope: "Read loading-scope state"
    Scope-->>Display: "Return active or inactive state"
    alt "Loading is active"
        Display->>View: "Render loading avatar and text bars"
    else "Loading is inactive"
        Display->>View: "Render avatar, name, and optional subtitle"
    end
```

## Avatar Handling

The avatar path has two layers:

1. `useProxiedImageUrl` receives `avatarUrl` and returns the source suitable for display.
2. `SquareAvatar` receives the resolved source, or `undefined` when no source is available, and uses `name` as the fallback.

This keeps URL policy outside User Display while ensuring that the visual component receives a consistent source-or-fallback input. The same `size` and `shape` values are forwarded to the avatar in both loaded and loading states.

## Layout and Styling Contract

The row's layout is intentionally shared between the loaded and skeleton branches:

- `flex` and `items-center` create the horizontal identity row.
- `min-w-0` on the row and text wrapper enables truncation in constrained containers.
- `flex-1` gives the text region the remaining width.
- `gap-2` separates the avatar from the text.
- The name and subtitle are truncated rather than wrapped.
- `className` is applied to the outer row, allowing callers to add placement or surface-specific styling without changing the internal structure.

The component relies on the shared design-system classes, including `text-ods-text-primary`, `text-ods-text-secondary`, `text-h4`, and `text-h6`, rather than defining local style rules.

## Loading Behavior Details

The loading and loaded rows are designed to occupy equivalent geometry, which helps prevent layout shifts while content becomes available. The skeleton's avatar uses the requested dimensions, and its text bars use the same compact-versus-regular distinction as the loaded name.

There is a deliberate distinction between the loaded subtitle and the skeleton subtitle:

- The loaded row displays the subtitle only when it is truthy. An empty string or `null` produces no visible subtitle.
- The skeleton reserves a subtitle line when `subtitle !== undefined`. Therefore, passing an empty string reserves the second skeleton line while loading, even though the loaded state will not display a second line.

Callers that want exact loaded and loading geometry should either omit `subtitle` entirely when no second line is expected or provide a meaningful subtitle value.

## Accessibility Considerations

- The avatar receives `alt={name}`, giving the image a meaningful text alternative.
- The name remains visible next to the avatar, so the identity is not conveyed by imagery alone.
- The loading skeleton is marked `aria-hidden` to avoid exposing placeholder bars as content to assistive technology.
- Truncation preserves the row's compact layout, but callers should ensure that the full name remains available elsewhere when the complete value is essential to the task.

## Integration Guidance

Use User Display when multiple surfaces need the same avatar-and-identity treatment, especially list rows, comment-style headers, and compact video or content overlays. Pass explicit `size`, `shape`, or `compact` values when the surrounding surface has a visual density requirement; otherwise, the component defaults to a 32-pixel square avatar with regular typography.

The component expects its parent tree to provide the loading-scope context used by `useLoadingScope`. When no loading scope is active, it renders the normal row. When a shared loading scope is active, it automatically renders the skeleton without requiring callers to maintain a separate loading prop.

## Dependency Summary

| Dependency | Role in User Display | Origin |
| --- | --- | --- |
| `cn` | Combines fixed and caller-provided classes. | `openframe-oss-lib` shared utility |
| `useProxiedImageUrl` | Resolves an avatar URL for display. | `openframe-oss-lib` chat hook |
| `TextLineSkeleton` | Provides name and subtitle loading bars. | `openframe-oss-lib` loading primitive |
| `useLoadingScope` | Detects whether the surrounding loading scope is active. | `openframe-oss-lib` UI loading scope |
| `SquareAvatar` | Renders the loaded or loading avatar box. | `openframe-oss-lib` UI primitive |

The application consumes these capabilities through the pinned `@flamingo-stack/openframe-frontend-core` package. User Display itself is not an application-owned data or network service; its behavior is assembled from shared presentation primitives.

## Maintenance Notes

When changing User Display, keep the following invariants in mind:

- Preserve equivalent row geometry between `UserDisplay` and `UserDisplaySkeleton`.
- Forward avatar `size` and `shape` consistently to both branches.
- Keep the text wrapper `min-w-0` and `flex-1` behavior so truncation works in narrow layouts.
- Treat changes to the subtitle condition carefully because loaded and skeleton rendering intentionally use different checks.
- Keep URL handling in the shared image hook rather than embedding proxy or authentication logic in the component.
- Update the shared source documentation link or package assumptions if the component moves to another library location.
