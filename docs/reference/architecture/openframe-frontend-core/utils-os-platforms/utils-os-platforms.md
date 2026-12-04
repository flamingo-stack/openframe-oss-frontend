# Utils Os Platforms

The Utils Os Platforms module defines the canonical operating-system platform options used by OpenFrame frontend applications. It provides a small, typed registry for Windows, Linux, and MacOS, pairing each platform identifier with its display name and generated brand icon. The module also establishes Windows as the default platform.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository's web application. The source file is [os-platforms.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/os-platforms.ts).

## Purpose And Scope

Utils Os Platforms centralizes platform metadata that would otherwise be duplicated across selectors, filters, device views, and platform-aware UI. Its responsibilities are deliberately narrow:

- Define the supported OS-level platform identifiers.
- Associate each identifier with a stable display name.
- Associate each platform with a React SVG icon component.
- Expose an ordered list for rendering platform choices.
- Provide a fallback identifier for callers that need an initial selection.

The module does not detect the visitor's operating system, validate platform configuration, or perform device filtering. Those behaviors belong to callers and other platform-oriented utilities.

## Module Architecture

The module has one type contract, one registry, and one default value. The registry imports generated brand-logo components and stores them as values implementing the shared React component type.

```mermaid
flowchart LR
    Consumer["Frontend Consumer"] --> Registry["OS_PLATFORMS Registry"]
    Consumer --> Default["DEFAULT_OS_PLATFORM"]
    Registry --> Option["OSPlatformOption Contract"]
    Option --> Windows["WindowsClassicIcon"]
    Option --> Linux["LinuxIcon"]
    Option --> Macos["MacosIcon"]
```

### Core Components

#### OSPlatformOption

`OSPlatformOption` is the public option shape:

- `id`: an `OSPlatformId` value identifying the operating system.
- `name`: the user-facing platform name.
- `icon`: a React component accepting SVG properties and rendering the platform mark.

The icon is typed as `ComponentType<SVGProps<SVGSVGElement>>`, allowing consumers to pass normal SVG attributes such as size, class names, and accessibility properties according to the icon component's implementation.

#### OSPlatformId

`OSPlatformId` is a string-literal union containing the supported identifiers:

- `windows`
- `linux`
- `darwin`

The `darwin` identifier represents the MacOS option. Keeping the identifier aligned with the underlying operating-system family avoids changing stored or exchanged values when the display label is customized.

#### OS_PLATFORMS

`OS_PLATFORMS` is the ordered platform registry:

| Identifier | Display Name | Icon Component |
| --- | --- | --- |
| `windows` | Windows | `WindowsClassicIcon` |
| `linux` | Linux | `LinuxIcon` |
| `darwin` | MacOS | `MacosIcon` |

The array order is part of the module's presentation behavior. Consumers that map over the array receive Windows first, followed by Linux and MacOS.

#### DEFAULT_OS_PLATFORM

`DEFAULT_OS_PLATFORM` is set to `windows`. It supplies an initial or fallback selection for a consumer that does not have a persisted, detected, or server-provided platform value.

## Dependency Relationships

The module depends on React's component and SVG property types and on three generated brand-logo components. It has no network, storage, state-management, or runtime configuration dependency.

```mermaid
flowchart TD
    ReactTypes["React Component And SVG Types"] --> PlatformModule["Utils Os Platforms"]
    WindowsIcon["Generated Windows Icon"] --> PlatformModule
    LinuxIcon["Generated Linux Icon"] --> PlatformModule
    MacosIcon["Generated MacOS Icon"] --> PlatformModule
    PlatformModule --> FrontendApp["OpenFrame Frontend Application"]
```

The generated icon imports are implementation dependencies rather than platform-detection dependencies. Replacing an icon changes presentation only; it does not change the platform identifiers or selection semantics.

## Data Flow

A typical consumer reads the registry, renders one option per entry, and stores or submits the selected identifier. The icon component is passed the rendering props by the consumer.

```mermaid
sequenceDiagram
    participant Consumer as Frontend Consumer
    participant Registry as OS_PLATFORMS
    participant Icon as Selected Icon Component
    Consumer->>Registry: Read ordered platform options
    Registry-->>Consumer: Return id, name, and icon
    Consumer->>Icon: Render SVG with consumer props
    Icon-->>Consumer: Display platform mark
    Consumer->>Consumer: Store or submit selected id
```

The module itself does not mutate the registry or manage the selected value. Selection state remains owned by the consuming component.

## Selection Process

The default path is intended for forms, filters, or other controls that need a valid initial value. A consumer may replace the default when a more authoritative value is available.

```mermaid
flowchart TD
    Start["Consumer Initializes Platform"] --> Provided{{"Value Provided?"}}
    Provided -->|"No"| UseDefault["Use DEFAULT_OS_PLATFORM"]
    Provided -->|"Yes"| UseProvided["Use Provided OSPlatformId"]
    UseDefault --> Render["Find Matching OS_PLATFORMS Entry"]
    UseProvided --> Render
    Render --> Display["Render Name And Icon"]
    Display --> Submit["Use Identifier In Consumer Workflow"]
```

The diagram describes a recommended consumption pattern, not logic executed inside the module. `DEFAULT_OS_PLATFORM` is only a value; it does not automatically select or render anything.

## Public API Summary

The module exports the following symbols:

| Symbol | Kind | Role |
| --- | --- | --- |
| `OSPlatformId` | Type | Restricts platform identifiers to supported values. |
| `OSPlatformOption` | Interface | Describes a platform option and its icon component. |
| `OS_PLATFORMS` | Constant | Provides the ordered Windows, Linux, and MacOS options. |
| `DEFAULT_OS_PLATFORM` | Constant | Provides the default `windows` identifier. |

A minimal consumer can use the registry as follows:

```tsx
import { DEFAULT_OS_PLATFORM, OS_PLATFORMS } from '@flamingo-stack/openframe-frontend-core';

const initialPlatform = DEFAULT_OS_PLATFORM;

const platformOptions = OS_PLATFORMS.map(({ id, name, icon: Icon }) => ({
  id,
  label: name,
  Icon,
}));
```

The example preserves the module's identifier values while adapting `name` and `icon` to the naming expected by a selector implementation.

## Invariants And Design Considerations

### Identifier Stability

Consumers should persist and exchange `id` values rather than display names. Display names are presentation text and may change independently of the underlying identifier.

### Registry Completeness

Every supported platform should have exactly one entry in `OS_PLATFORMS`, and every entry should satisfy `OSPlatformOption`. Adding a platform requires updating the identifier union, the registry, and the corresponding icon import.

### Presentation Order

The array is ordered data, not merely a set. Changes to its order affect menus and other consumers that render it directly. Reordering should therefore be intentional and reviewed as a user-interface change.

### Default Compatibility

`DEFAULT_OS_PLATFORM` must remain a member of `OSPlatformId` and should correspond to an entry in `OS_PLATFORMS`. Otherwise, consumers that resolve the default through the registry could not render a matching option.

### Icon Contract

Icons must be compatible with `ComponentType<SVGProps<SVGSVGElement>>`. This keeps the registry independent from a particular rendering wrapper and lets consumers provide SVG attributes at the point of use.

## Runtime Behavior And Limitations

Utils Os Platforms is a static metadata module:

- It has no asynchronous behavior.
- It performs no browser or device detection.
- It does not read environment variables.
- It does not call APIs or publish events.
- It does not persist selections.
- It does not normalize aliases such as `macos` into `darwin`.

Applications needing detection or normalization should perform that work before selecting an `OSPlatformId`, then use this module for the canonical options and presentation metadata.

## Maintenance Guidance

When changing this module:

1. Update the `OSPlatformId` union when adding or removing a supported platform.
2. Add or remove the matching generated icon import.
3. Keep the registry entry's `id`, `name`, and icon aligned.
4. Verify that the default remains present in the registry.
5. Check consumers that depend on array order or the Windows default.
6. Preserve the external artifact source relationship documented above.

Because this module is delivered through `@flamingo-stack/openframe-frontend-core`, changes may affect every application that consumes the artifact, not only the local frontend entry point.

## Summary

Utils Os Platforms provides the canonical, typed presentation registry for three operating-system choices: Windows, Linux, and MacOS. `OSPlatformOption` defines the shape, `OS_PLATFORMS` defines the ordered choices and icons, and `DEFAULT_OS_PLATFORM` defines the Windows fallback. The module remains intentionally stateless so that consuming features can own detection, selection, persistence, and validation while sharing consistent platform metadata.
