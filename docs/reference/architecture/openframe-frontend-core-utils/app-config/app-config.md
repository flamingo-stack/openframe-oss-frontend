# App Config

The App Config module provides the application identity and feature flags used by the OpenFrame frontend. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the web application in this repository.

The module deliberately exposes a small, stable configuration surface:

- `APP_CONFIG` contains the default application metadata and enabled feature flags.
- `getAppConfig()` returns the shared configuration object.
- `getAppType()` resolves the application type from the Next.js build-time environment when available and falls back to `openmsp` in other hosts.

The implementation is maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/app-config.ts).

## Module Position

App Config is a utility module within `openframe-frontend-core-utils`. It is not an application route, service, or state store. Its role is to provide process-wide identity and capability information to UI and integration code without requiring each caller to reconstruct configuration.

At runtime, the frontend receives the module through the pinned preview package dependency:

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Pinned package reference:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- **Owning repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)

```mermaid
flowchart LR
    WebApp["OpenFrame Web Application"] --> FrontendCore["OpenFrame Frontend Core"]
    FrontendCore --> Utils["Frontend Core Utilities"]
    Utils --> AppConfig["App Config"]
    AppConfig --> Identity["Application Identity"]
    AppConfig --> Flags["Feature Flags"]
    AppConfig --> AppType["Resolved Application Type"]
```

## Configuration Contract

### Application Metadata

`APP_CONFIG.app` is a readonly object containing the default identity for the application:

| Property | Value | Meaning |
| --- | --- | --- |
| `type` | `openmsp` | Stable application type used by the default configuration. |
| `name` | `OpenMSP` | Human-readable application name. |
| `domain` | `openmsp.ai` | Primary domain associated with the default application identity. |

The `as const` assertion makes these values literal and readonly at the TypeScript type level. Callers can read the configuration, but the module does not expose a mutation API.

### Feature Flags

`APP_CONFIG.features` currently contains two enabled flags:

| Flag | Default | Purpose |
| --- | --- | --- |
| `announcements` | `true` | Indicates that announcement-related functionality is enabled. |
| `notifications` | `true` | Indicates that notification-related functionality is enabled. |

These flags are configuration data only. The App Config module does not implement announcement delivery, notification rendering, persistence, or dismissal behavior.

## Public Components

### `APP_CONFIG`

`APP_CONFIG` is the module-level configuration constant. It is the canonical source for the default application name, domain, type, and feature flags.

```typescript
export const APP_CONFIG = {
  app: {
    type: 'openmsp',
    name: 'OpenMSP',
    domain: 'openmsp.ai',
  },
  features: {
    announcements: true,
    notifications: true,
  },
} as const;
```

Because the object is shared, consumers should treat it as immutable configuration. Prefer reading values through `APP_CONFIG` or `getAppConfig()` rather than creating a second copy of the defaults.

### `getAppConfig()`

`getAppConfig()` returns the `APP_CONFIG` object directly. It has no parameters, performs no I/O, and does not construct a new configuration object on each call.

```typescript
export function getAppConfig() {
  return APP_CONFIG;
}
```

This accessor gives callers a function-based API that can remain stable if configuration loading changes in the future, while preserving the current synchronous behavior.

### `getAppType()`

`getAppType()` resolves only the application type. Its resolution order is:

1. Read `process.env.NEXT_PUBLIC_APP_TYPE`.
2. If the value is empty or undefined, return `openmsp`.
3. If accessing `process` fails because the host does not provide it, return `openmsp`.

The exact `process.env.NEXT_PUBLIC_APP_TYPE` member expression is intentionally present so Next.js or webpack can statically inline the public environment variable during a build. The `try`/`catch` protects Vite, Create React App, and other embedded React hosts where `process` may not exist at runtime.

```typescript
export function getAppType() {
  try {
    return process.env.NEXT_PUBLIC_APP_TYPE || 'openmsp';
  } catch {
    return 'openmsp';
  }
}
```

`getAppType()` is independent of `APP_CONFIG.app.type`: the constant represents the default configuration object, while the function permits a host-specific build-time application type.

## Resolution Flow

```mermaid
flowchart TD
    Start["Call getAppType()"] --> ReadEnv["Read NEXT_PUBLIC_APP_TYPE"]
    ReadEnv --> HasValue{{"Value available?"}}
    HasValue -->|"Yes"| ReturnEnv["Return configured application type"]
    HasValue -->|"No"| ReturnDefault["Return openmsp"]
    ReadEnv --> AccessError{{"Host exposes process?"}}
    AccessError -->|"No"| ReturnDefault
    ReturnEnv --> End["Resolved"]
    ReturnDefault --> End
```

The environment read is synchronous and local. There is no network request, storage lookup, asynchronous initialization, or runtime configuration fetch.

## Component Interaction

The typical interaction pattern separates default configuration from host-specific type resolution:

```mermaid
sequenceDiagram
    participant Consumer as Frontend Consumer
    participant Module as App Config Module
    participant Build as Build Environment

    Consumer->>Module: getAppConfig()
    Module-->>Consumer: Shared APP_CONFIG object
    Consumer->>Module: getAppType()
    Module->>Build: Read NEXT_PUBLIC_APP_TYPE
    Build-->>Module: Value, empty result, or unavailable process
    Module-->>Consumer: Configured type or openmsp fallback
```

This design lets shared UI code use a common configuration contract while allowing different application hosts to specialize the application type at build time.

## Usage Guidance

### Reading General Configuration

Use `getAppConfig()` when a caller needs the complete application identity and feature flags.

```typescript
import { getAppConfig } from '@flamingo-stack/openframe-frontend-core/utils/app-config';

const config = getAppConfig();
const applicationName = config.app.name;
const announcementsEnabled = config.features.announcements;
```

### Reading Only the Application Type

Use `getAppType()` when behavior depends specifically on the host application type.

```typescript
import { getAppType } from '@flamingo-stack/openframe-frontend-core/utils/app-config';

const appType = getAppType();
```

### Avoiding Incorrect Assumptions

- Do not use `getAppType()` as a replacement for the complete `APP_CONFIG` object; it returns only a string.
- Do not assume that changing `NEXT_PUBLIC_APP_TYPE` changes `APP_CONFIG.app.type`; these are separate APIs.
- Do not expect feature flags to activate behavior by themselves. The consuming feature must check the relevant flag.
- Do not mutate `APP_CONFIG`; its values are intended to be readonly defaults.
- Do not add runtime secrets to this module. The `NEXT_PUBLIC_` environment namespace is intended for values that can be exposed to browser code.

## Data And Failure Boundaries

App Config has a deliberately narrow failure boundary:

| Concern | Behavior |
| --- | --- |
| Default metadata | Always available from the module constant. |
| Feature flags | Always available from the module constant. |
| Build-time application type | Uses `NEXT_PUBLIC_APP_TYPE` when the host/build system provides it. |
| Missing environment value | Falls back to `openmsp`. |
| Missing `process` global | Caught and falls back to `openmsp`. |
| Network or backend failure | Not applicable; the module performs no remote access. |
| Persistence failure | Not applicable; the module does not read or write storage. |

```mermaid
flowchart LR
    Defaults["Readonly Defaults"] --> ConfigConsumers["Configuration Consumers"]
    Environment["Build-Time Public Environment"] --> TypeResolver["getAppType"]
    MissingEnvironment["Missing or Unsupported Host"] --> Fallback["openmsp Fallback"]
    TypeResolver --> ConfigConsumers
    Fallback --> ConfigConsumers
```

## Testing Considerations

Tests for consumers should cover both configuration paths:

1. Reading the default metadata and feature flags from `getAppConfig()`.
2. Resolving a supplied `NEXT_PUBLIC_APP_TYPE` value.
3. Falling back to `openmsp` when the variable is empty or undefined.
4. Falling back to `openmsp` when `process` is unavailable in an embed-like host.
5. Confirming that consumers do not require asynchronous setup or network mocks.

When testing `getAppType()`, isolate environment mutation between test cases. Since bundlers may replace the exact environment expression at build time, tests should reflect the host's actual build configuration rather than relying only on a browser runtime assignment.

## Operational Notes

The frontend artifact is consumed at a pinned preview-package reference, so changes to the implementation are delivered through the OpenFrame OSS Library package lifecycle rather than through local application configuration. The module itself publishes no endpoints, messages, files, or persistent records.

The surrounding frontend application also consumes `openframe_common` and `async_nats`, but App Config has no direct dependency on those runtime artifacts. Its responsibility ends at supplying local application identity, feature flags, and the build-time application type.

## Summary

App Config is a small configuration boundary with three public components. `APP_CONFIG` provides immutable defaults, `getAppConfig()` exposes those defaults synchronously, and `getAppType()` resolves a host-specific type with a safe `openmsp` fallback. Together they give shared frontend code a predictable configuration contract across Next.js builds and non-Next embedded React hosts.
