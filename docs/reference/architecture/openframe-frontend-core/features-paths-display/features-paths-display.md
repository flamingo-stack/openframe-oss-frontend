# Features Paths Display

The Features Paths Display module provides a shared React component for presenting platform-specific file and folder paths in a consistent OpenFrame interface. It combines an optional title and description with a bordered path list, optional leading icons, and copy actions. The module also supplies the standard OpenFrame installation paths and platform-specific diagnostic commands.

The implementation is published by the OpenFrame OSS Library as `@flamingo-stack/openframe-frontend-core` and is consumed by this repository's web application. The source of truth is [`paths-display.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/paths-display.tsx).

## Module Responsibilities

Features Paths Display has three closely related responsibilities:

- Render a reusable list of paths with OpenFrame Design System styling.
- Preserve the page's loading layout while paths are being read asynchronously.
- Provide canonical OpenFrame paths and a doctor command for Windows, macOS, and Linux.

It does not read the filesystem, invoke a diagnostic command, or write to the clipboard itself. The caller supplies paths and decides what `onCopyPath` does.

## Architecture Overview

The module is a small presentation and platform-constants layer. `PathsDisplay` owns rendering and loading-state selection, while the path and command helpers expose static platform data.

```mermaid
flowchart LR
    Caller["Feature or page"] --> Display["PathsDisplay"]
    Caller --> Paths["getOpenFramePaths"]
    Caller --> Doctor["getOpenFrameDoctorCommand"]
    Display --> Scope["useLoadingScope"]
    Display --> Loading["PathsDisplaySkeleton"]
    Display --> Copy["onCopyPath callback"]
    Display --> UI["Button and Copy02Icon"]
    Display --> Skeleton["LoadingItems and TextLineSkeleton"]
```

The component comes from the library boundary rather than being implemented in the application repository. The application supplies runtime context, content, and side effects; the library supplies the visual contract and platform data.

## Core Components

### PathsDisplayProps

`PathsDisplayProps` defines the public component contract:

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `paths` | `readonly string[] \| string[]` | Required | Paths to render. An empty array represents no available paths or, inside a loading scope, paths that have not been read yet. |
| `onCopyPath` | `(path: string) => void` | None | Receives the selected path when a copy button is activated. |
| `title` | `string` | None | Optional heading displayed above the list. |
| `description` | `string` | None | Optional supporting text displayed below the title. |
| `className` | `string` | None | Additional classes for the outer layout container. |
| `showCopyButtons` | `boolean` | `true` | Enables copy controls when a callback is also supplied. |
| `copyIconSize` | `string` | `w-6 h-6` | Classes controlling the copy icon dimensions. |
| `leadingIcon` | `React.ReactNode` | None | Content rendered before every path, such as a platform icon. |

The component accepts both mutable and readonly string arrays so callers can pass the exported `OPENFRAME_PATHS` values without copying them first.

### getOpenFramePaths

`getOpenFramePaths(platform)` returns a new mutable array containing the canonical paths for the selected `OpenFramePathsPlatform`. The supported platform keys are:

- `windows`
- `darwin`
- `linux`

Because the function returns a new array with the spread operator, callers can modify the returned list without mutating the exported constants.

### getOpenFrameDoctorCommand

`getOpenFrameDoctorCommand(platform)` returns the platform-specific command intended to diagnose installation problems and repair the agent. The function performs a direct lookup in `OPENFRAME_DOCTOR_COMMANDS`; it does not execute or validate the command.

### Exported Platform Constants

The module exports two constant maps:

- `OPENFRAME_PATHS`: canonical installation and support paths grouped by platform.
- `OPENFRAME_DOCTOR_COMMANDS`: diagnostic commands grouped by the same platform keys.

`OpenFramePathsPlatform` is derived from the keys of `OPENFRAME_PATHS`, keeping the path and command APIs aligned at the type level.

## Rendering Behavior

The rendering path is determined by the supplied paths and the nearest loading scope:

```mermaid
flowchart TD
    Start["Render PathsDisplay"] --> HasPaths{"Paths available?"}
    HasPaths -->|"Yes"| Real["Render title, description, and path rows"]
    HasPaths -->|"No"| InScope{"Inside loading scope?"}
    InScope -->|"Yes"| Skeleton["Render PathsDisplaySkeleton"]
    InScope -->|"No"| Empty["Render nothing"]
    Real --> CopyChoice{"Copy enabled and callback supplied?"}
    CopyChoice -->|"Yes"| CopyButton["Render copy button per row"]
    CopyChoice -->|"No"| PathOnly["Render path rows without controls"]
```

### Loaded State

When `paths` contains one or more entries, the component renders:

1. An outer vertical layout with a configurable `className`.
2. The optional title using the module's primary text style.
3. The optional description using the secondary text style.
4. A bordered, rounded frame containing one row per path.
5. An optional leading icon in each row.
6. A truncated path label with primary text styling.
7. A copy button when both `showCopyButtons` and `onCopyPath` are truthy.

Each path row uses the path string as its React key and includes `data-loading-item`, allowing surrounding loading behavior to identify the rendered item.

The copy button is a bare icon button with an accessible label in the form `Copy <path>`. Clicking it calls `onCopyPath(path)` and leaves clipboard behavior to the caller.

### Empty State Outside Loading

If `paths` is absent or empty and the component is not inside a loading scope, it returns `null`. This allows a page to omit the entire section when there are no paths to present.

### Loading State

If `paths` is absent or empty while `useLoadingScope()` reports an active loading scope, the component renders `PathsDisplaySkeleton` instead of returning `null`. The skeleton intentionally preserves the loaded layout:

- The title, description, and leading icon are retained when supplied.
- The frame and row spacing match the loaded state.
- `PATHS_DISPLAY_SKELETON_ROWS` controls the default number of placeholder rows and is set to `2`.
- Placeholder widths cycle through `w-3/5`, `w-2/5`, `w-1/2`, and `w-1/3`.
- A copy-button placeholder is shown when the loaded component would expose copy actions, based on `showCopyButtons && !!onCopyPath`.

The skeleton is marked `aria-hidden`, because it is visual loading feedback rather than content that should be announced as paths.

## Data Flow And Interaction

```mermaid
sequenceDiagram
    participant Page as "Page or feature"
    participant Display as "PathsDisplay"
    participant Scope as "Loading scope"
    participant User as "User"
    participant Handler as "Copy handler"

    Page->>Display: Pass paths and presentation props
    Display->>Scope: Read loading state
    Scope-->>Display: Loading or settled
    alt paths are available
        Display-->>Page: Render path rows
        User->>Display: Activate copy button
        Display->>Handler: onCopyPath(path)
        Handler-->>User: Clipboard or toast behavior
    else paths are being read
        Display-->>Page: Render matching skeleton
    else no paths are available
        Display-->>Page: Render nothing
    end
```

The component intentionally separates presentation from side effects. A host page can use `navigator.clipboard`, a toast system, or another application-specific mechanism without the shared component needing to know about it.

## Platform Path Catalog

The current `OPENFRAME_PATHS` values are:

| Platform | Paths |
| --- | --- |
| Windows | `C:\\Program Files\\OpenFrame`; `C:\\ProgramData\\OpenFrame`; `C:\\ProgramData\\OpenFrameInstall`; `C:\\Program Files\\Orbit` |
| macOS (`darwin`) | `/Library/LaunchDaemons/com.openframe.client.plist`; `/Library/Application Support/OpenFrame/meshcentral-agent/` |
| Linux | `/opt/openframe/` |

These values are display data. The module does not check whether a path exists on the host system.

## Doctor Commands

The current commands are:

| Platform | Command Intent |
| --- | --- |
| Windows | Change to the user home directory, download `openframe-client.exe`, and run `openframe-client.exe doctor` through PowerShell. |
| macOS | Change to the user home directory, download `openframe-client`, and run `openframe-client doctor`. |
| Linux | Change to the user home directory, download `openframe-client`, and run `openframe-client doctor`. |

The returned strings contain the command text only. A caller that presents them as executable instructions should provide the appropriate shell context and should independently verify download and execution policies.

## Styling And Layout Contract

The module centralizes its layout classes so the loaded list and skeleton remain aligned:

- `PATHS_CLASS` establishes a vertical stack with consistent row gaps.
- `PATHS_FRAME_CLASS` creates the bordered, rounded list frame.
- `PATHS_ROW_CLASS` aligns the icon, path, and action horizontally and removes the bottom border from the final row.
- The path label uses `min-w-0`, `flex-1`, and `truncate` so long paths do not force the layout wider.
- The copy control is marked `shrink-0` so it remains visible when the path is truncated.

The component uses the library's `cn` utility for class composition and the shared `Button`, `buttonVariants`, `LoadingItems`, `TextLineSkeleton`, and `Copy02Icon` primitives. This keeps the loading and interactive states consistent with the rest of the library.

## Integration Guidance

A consuming page typically follows this sequence:

1. Select a platform using the application's platform detection or configuration.
2. Obtain paths with `getOpenFramePaths(platform)`.
3. Render `PathsDisplay` with a title and description appropriate to the page.
4. Pass a copy callback if clipboard or notification behavior is required.
5. Use `getOpenFrameDoctorCommand(platform)` when a diagnostic instruction is needed.

```tsx
import {
  PathsDisplay,
  getOpenFrameDoctorCommand,
  getOpenFramePaths,
} from '@flamingo-stack/openframe-frontend-core'

const platform = 'linux'
const paths = getOpenFramePaths(platform)
const doctorCommand = getOpenFrameDoctorCommand(platform)

<PathsDisplay
  paths={paths}
  title="OpenFrame Installation Paths"
  description="Check these locations when diagnosing the installation."
  onCopyPath={path => navigator.clipboard.writeText(path)}
/>
```

The example shows the public API. Actual application code may import from a repository-specific package entry point, depending on how the library is bundled.

## Edge Cases And Maintenance Notes

- Empty paths have two meanings: they render a skeleton inside a loading scope and render nothing otherwise.
- Copy buttons are not rendered merely because `showCopyButtons` is `true`; an `onCopyPath` callback is also required.
- `leadingIcon` is rendered once per row, so callers should provide an icon that is appropriate for repeated use.
- Long paths are visually truncated, but the complete path is retained in the copy callback and accessible label.
- The current row key is the path value. Callers should provide unique paths to avoid duplicate React keys.
- Platform values must remain synchronized across `OPENFRAME_PATHS`, `OpenFramePathsPlatform`, and `OPENFRAME_DOCTOR_COMMANDS`.
- Doctor commands are static strings. Changes to download hosts, shell syntax, or executable names require updating the library source and its consumers.
- The module does not perform filesystem access, command execution, clipboard writes, error handling, or success notifications.

## Testing Considerations

Tests for consumers or the library should cover:

- Rendering all supplied paths in order.
- Optional title, description, and leading icon rendering.
- Copy button visibility for each combination of `showCopyButtons` and `onCopyPath`.
- Invocation of `onCopyPath` with the exact selected path.
- Null rendering for empty paths outside a loading scope.
- Skeleton rendering for empty paths inside a loading scope.
- Preservation of the default skeleton row count and copy-button placeholder behavior.
- Correct path and doctor-command lookup for each supported platform.
- Isolation of the array returned by `getOpenFramePaths` from the exported constant data.

## Source And Ownership

Features Paths Display is implemented in the OpenFrame OSS Library, not in the application repository. Its source file and commit-pinned reference are:

- [`openframe-frontend-core/src/components/features/paths-display.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/paths-display.tsx)

The application repository consumes this library artifact at the pinned package reference recorded in the repository ecosystem metadata.
