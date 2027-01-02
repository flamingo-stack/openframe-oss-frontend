# Os Platforms

The Os Platforms module defines the canonical operating-system choices used by the OpenFrame frontend. It provides a small, typed catalog for Windows, Linux, and macOS, associates each choice with its display name and React SVG icon, and identifies Windows as the default selection.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed by this repository's web application at runtime. Its implementation is intentionally data-oriented: there are no network calls, mutable stores, platform detection side effects, or persistence operations in the module itself.

## Module At a Glance

| Concern | Implementation |
| --- | --- |
| Platform identifiers | The `OSPlatformId` union: `windows`, `linux`, and `darwin` |
| Display metadata | `OSPlatformOption.name` |
| Visual metadata | `OSPlatformOption.icon`, a React component rendering an SVG icon |
| Available choices | The `OS_PLATFORMS` ordered array |
| Initial choice | `DEFAULT_OS_PLATFORM`, set to `windows` |
| Owning library | `@flamingo-stack/openframe-frontend-core` |
| Source | [`os-platforms.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/os-platforms.ts) |

## Responsibilities

The Os Platforms module has three focused responsibilities:

1. **Constrain identifiers.** `OSPlatformId` limits platform values to the identifiers supported by the catalog.
2. **Describe selectable options.** `OSPlatformOption` combines an identifier, human-readable name, and icon component into one option model.
3. **Publish stable defaults.** `OS_PLATFORMS` provides the available options in a consistent order, while `DEFAULT_OS_PLATFORM` provides the fallback selection.

It does not determine which operating system a visitor is using. Runtime detection belongs to a separate platform-detection or device-information flow; this module only defines the supported option vocabulary and presentation metadata.

## Architecture Overview

The module sits at the boundary between shared frontend contracts and visual controls. Consumers import the catalog and render the supplied icon component without needing to duplicate platform names, identifiers, or icon selection logic.

```mermaid
flowchart LR
    SharedCore["OpenFrame Frontend Core"] --> OsModule["Os Platforms Module"]
    OsModule --> PlatformType["OSPlatformId"]
    OsModule --> PlatformOption["OSPlatformOption"]
    OsModule --> PlatformCatalog["OS_PLATFORMS"]
    OsModule --> DefaultPlatform["DEFAULT_OS_PLATFORM"]
    PlatformCatalog --> WindowsOption["Windows Option"]
    PlatformCatalog --> LinuxOption["Linux Option"]
    PlatformCatalog --> MacosOption["MacOS Option"]
    WindowsOption --> WindowsIcon["Windows SVG Icon"]
    LinuxOption --> LinuxIcon["Linux SVG Icon"]
    MacosOption --> MacosIcon["MacOS SVG Icon"]
    PlatformCatalog --> Consumer["Web Application Consumer"]
```

## Public Contract

### Os Platform Identifier

`OSPlatformId` is a string-literal union with three values:

| Identifier | Display Name | Meaning |
| --- | --- | --- |
| `windows` | Windows | Microsoft Windows operating systems |
| `linux` | Linux | Linux-based operating systems |
| `darwin` | MacOS | Apple macOS, represented by the Darwin identifier |

The distinction between `darwin` and `MacOS` is deliberate. The identifier is a stable machine-facing value, while `MacOS` is the display label shown to users. Consumers should use the identifier for comparisons, serialization, filtering, and API payloads, and use `name` for visible text.

### Os Platform Option

`OSPlatformOption` has the following shape:

```typescript
interface OSPlatformOption {
  id: OSPlatformId;
  name: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}
```

The `icon` field is a React component type accepting SVG properties. This allows a consumer to pass presentation properties such as size, color, class name, or accessibility attributes at render time while keeping icon selection centralized in the catalog.

### Platform Catalog

`OS_PLATFORMS` contains exactly three options in this order:

1. Windows, using the `windows` identifier and `WindowsClassicIcon`.
2. Linux, using the `linux` identifier and `LinuxIcon`.
3. MacOS, using the `darwin` identifier and `MacosIcon`.

The array is the source of truth for enumerating supported choices. Consumers should iterate over it rather than maintaining a second list of operating systems.

### Default Platform

`DEFAULT_OS_PLATFORM` is typed as `OSPlatformId` and currently equals `windows`. It is a fallback value, not a runtime detection result. A consumer can use it to initialize a form, choose an initial filter, or provide a safe value when no platform has been selected.

## Component Relationships

The relationships are intentionally one-directional: the identifier type constrains option records, the option records reference icon components, and the catalog exposes those records to consumers.

```mermaid
classDiagram
    class OSPlatformId {
        <<union>>
        windows
        linux
        darwin
    }
    class OSPlatformOption {
        +OSPlatformId id
        +string name
        +ComponentType icon
    }
    class OS_PLATFORMS {
        +OSPlatformOption[] options
    }
    class DEFAULT_OS_PLATFORM {
        +OSPlatformId value
    }
    OSPlatformOption --> OSPlatformId : constrains id
    OS_PLATFORMS o-- OSPlatformOption : contains
    DEFAULT_OS_PLATFORM --> OSPlatformId : uses
```

## Data Flow

The module's data flow is static and synchronous. Importing the module makes the catalog and default available; a consumer selects an option, renders its icon, and may use the identifier in subsequent application logic.

```mermaid
sequenceDiagram
    participant Consumer as Web Application Consumer
    participant Module as Os Platforms Module
    participant Catalog as OS_PLATFORMS
    participant Icon as Selected SVG Icon
    Consumer->>Module: Import catalog and default
    Module-->>Consumer: Return typed platform metadata
    Consumer->>Catalog: Iterate or find an option
    Catalog-->>Consumer: Return id, name, and icon
    Consumer->>Icon: Render with SVG properties
    Icon-->>Consumer: Render platform mark
    Consumer->>Consumer: Store or submit the selected id
```

## Selection Process

A typical selection flow uses the catalog for rendering and retains only the identifier as application state. The module does not prescribe a state-management library or event-handling strategy.

```mermaid
flowchart TD
    Start["Initialize Platform Selection"] --> LoadDefault["Read DEFAULT_OS_PLATFORM"]
    LoadDefault --> RenderOptions["Render OS_PLATFORMS"]
    RenderOptions --> UserChoice["User Chooses an Option"]
    UserChoice --> ReadId["Read Option id"]
    ReadId --> ValidateId["Type-Constrained Platform Identifier"]
    ValidateId --> PersistOrSubmit["Persist or Submit Selection"]
    RenderOptions --> RenderIcon["Render Option icon"]
    RenderIcon --> UserChoice
```

## Consumer Guidance

### Enumerating Options

Use `OS_PLATFORMS` when a UI needs to show all supported operating systems. This keeps ordering, labels, and icon choices consistent across controls.

```typescript
import { OS_PLATFORMS } from '@flamingo-stack/openframe-frontend-core';

const options = OS_PLATFORMS.map((platform) => ({
  value: platform.id,
  label: platform.name,
  Icon: platform.icon,
}));
```

### Rendering an Icon

Treat `icon` as a component constructor and render it with the SVG properties supported by the consuming UI.

```tsx
const platform = OS_PLATFORMS[0];
const Icon = platform.icon;

return <Icon aria-hidden="true" />;
```

### Initializing State

Use `DEFAULT_OS_PLATFORM` rather than repeating the string literal in application code. This preserves the module's role as the single source of truth for the fallback selection.

```typescript
import {
  DEFAULT_OS_PLATFORM,
  type OSPlatformId,
} from '@flamingo-stack/openframe-frontend-core';

let selectedPlatform: OSPlatformId = DEFAULT_OS_PLATFORM;
```

## Invariants And Compatibility

The following invariants are important for consumers and maintainers:

- Every catalog entry has an `id` accepted by `OSPlatformId`.
- Every catalog entry has a non-empty display name and an SVG-compatible icon component.
- `DEFAULT_OS_PLATFORM` is always one of the supported identifiers.
- `darwin` is the identifier for the display label `MacOS`; changing either value can affect filtering, persisted state, or integrations.
- The catalog order is observable by UI consumers and should change only intentionally.
- The module contains no asynchronous behavior and has no external configuration.

When adding an operating system, update the identifier union, add the icon import, add the catalog entry, and decide whether the default should change. Consumers that assume exactly three options should be reviewed at the same time.

## Dependency Boundaries

The module depends on two categories of code:

- **React type contracts.** `ComponentType` and `SVGProps` describe the icon component interface.
- **Generated brand icons.** The Windows, Linux, and macOS icon components provide the visual implementations referenced by the catalog.

The module does not depend on application services, NATS, GraphQL, browser APIs, storage, or device detection. It can therefore be imported by shared UI code without introducing runtime I/O.

```mermaid
flowchart TD
    ReactTypes["React Component Types"] --> OsPlatforms["Os Platforms Module"]
    WindowsIcon["WindowsClassicIcon"] --> OsPlatforms
    LinuxIcon["LinuxIcon"] --> OsPlatforms
    MacosIcon["MacosIcon"] --> OsPlatforms
    OsPlatforms --> SharedUi["Shared UI Control"]
    OsPlatforms --> AppState["Application Selection State"]
```

## Testing And Maintenance Considerations

The module is small enough that contract-focused tests provide the most value. Useful checks include:

- The catalog contains the expected identifiers.
- The catalog order remains Windows, Linux, then MacOS unless a deliberate product decision changes it.
- The default identifier is present in the catalog.
- Each option exposes a renderable icon component.
- The `darwin` identifier remains mapped to the `MacOS` display name.

Because the module is a static export, tests do not need network mocks, timers, browser storage, or asynchronous setup. Visual verification of the icon components belongs with the icon or shared UI tests that render them.

## Operational Summary

At runtime, the Os Platforms module acts as a shared metadata registry rather than a service. It standardizes the three operating-system choices available to frontend consumers, supplies the icon component associated with each choice, and provides Windows as the initial fallback. All selection behavior, persistence, validation beyond the TypeScript union, and operating-system detection remain responsibilities of the consuming application.
