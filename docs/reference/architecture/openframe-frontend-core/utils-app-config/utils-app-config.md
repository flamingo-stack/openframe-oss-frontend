# Utils App Config

The Utils App Config module provides the small, shared configuration surface used by OpenFrame frontend applications to identify the current application and expose feature availability. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and executed by this repository's web application.

The module has two related responsibilities:

- `APP_CONFIG` stores the current static application identity and feature defaults.
- `getAppType()` resolves the application type from the build environment when that value is available, while remaining safe in hosts that do not provide a Node-compatible `process` object.

The implementation is intentionally lightweight. It does not fetch remote configuration, mutate state, or contact an API.

## Module Location And Ownership

The implementation is maintained in the OpenFrame OSS Library rather than in the application repository:

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** `openframe-frontend-core/src/utils/app-config.ts`
- **Pinned artifact reference:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- **Verified source:** [app-config.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/app-config.ts)

This repository consumes the library through its frontend application. Changes to the implementation therefore originate in the library and become available here when the consumed artifact reference changes.

## Architecture Overview

Utils App Config is a leaf-level utility. Consumers read either the immutable static configuration object or a separately resolved application type. No component in this module owns lifecycle state, performs rendering, or establishes a network connection.

```mermaid
flowchart LR
    App["Frontend Application"] --> Config["Utils App Config"]
    Config --> Static["APP_CONFIG"]
    Config --> Resolver["getAppConfig()"]
    Config --> TypeResolver["getAppType()"]
    Build["Next or Webpack Build"] --> Env["NEXT_PUBLIC_APP_TYPE"]
    Env --> TypeResolver
    Host["Vite or CRA Embed Host"] --> TypeResolver
    TypeResolver --> Fallback["openmsp Fallback"]
```

The static and runtime paths are deliberately separate:

- `getAppConfig()` returns the complete `APP_CONFIG` object.
- `getAppType()` reads the build-time environment value independently and falls back to `openmsp` when it cannot read one.

## Public Components

### `APP_CONFIG`

`APP_CONFIG` is an immutable, literal configuration object exposed with TypeScript's `as const` assertion. Its current values are:

| Configuration Area | Key | Current Value | Purpose |
| --- | --- | --- | --- |
| Application identity | `app.type` | `openmsp` | Identifies the application platform. |
| Application identity | `app.name` | `OpenMSP` | Provides the display name. |
| Application identity | `app.domain` | `openmsp.ai` | Provides the application domain. |
| Feature defaults | `features.announcements` | `true` | Enables announcement-related behavior. |
| Feature defaults | `features.notifications` | `true` | Enables notification-related behavior. |

Because the object is declared with `as const`, TypeScript consumers receive literal types rather than broad mutable string and boolean types. This improves compile-time checking when configuration values are passed into other APIs.

### `getAppConfig()`

`getAppConfig()` is a zero-argument accessor that returns `APP_CONFIG` directly.

Its behavior is intentionally simple:

1. The function is called by application code.
2. The module returns the shared static object.
3. No copy is created.
4. No environment lookup or asynchronous work occurs.

The returned value should be treated as read-only. The `as const` declaration protects the type contract, but callers should also avoid runtime mutation because all callers receive the same object reference.

### `getAppType()`

`getAppType()` resolves only the application type. It does not return the full configuration object.

Its resolution order is:

1. Read `process.env.NEXT_PUBLIC_APP_TYPE`.
2. If the value is present and truthy, return it.
3. If the value is absent, return `openmsp`.
4. If accessing `process` fails because the host does not define it, return `openmsp`.

The source retains the exact `process.env.NEXT_PUBLIC_APP_TYPE` member expression so Next and Webpack can statically inline the public environment variable during a build. The `try`/`catch` protects browser-hosted React embeds built with environments such as Vite or Create React App, where `process` may not exist at runtime.

## Configuration And Resolution Flow

```mermaid
flowchart TD
    Start["Application Requests App Type"] --> Read["Read NEXT_PUBLIC_APP_TYPE"]
    Read --> Present{{"Value Present?"}}
    Present -->|"Yes"| ReturnEnv["Return Environment Value"]
    Present -->|"No"| ReturnDefault["Return openmsp"]
    Read --> AccessError{{"Environment Access Throws?"}}
    AccessError -->|"Yes"| ReturnDefault
    ReturnEnv --> Done["Application Receives App Type"]
    ReturnDefault --> Done
```

The access-error branch represents hosts where `process` is unavailable. In normal Next or Webpack builds, static replacement generally means the environment read is safe and resolved at build time. In an embed host, the fallback provides a stable platform identity instead of allowing an unresolved global to break application startup.

## Static Configuration Data Flow

`getAppConfig()` and `getAppType()` should not be assumed to be interchangeable. The former exposes the complete static configuration, while the latter allows the application type to vary by build environment.

```mermaid
sequenceDiagram
    participant Consumer as Frontend Consumer
    participant Module as Utils App Config
    participant Static as APP_CONFIG
    participant Runtime as Build Environment
    Consumer->>Module: getAppConfig()
    Module->>Static: Return shared configuration
    Static-->>Consumer: Identity and feature defaults
    Consumer->>Module: getAppType()
    Module->>Runtime: Read NEXT_PUBLIC_APP_TYPE
    Runtime-->>Module: Value or unavailable environment
    Module-->>Consumer: Configured type or openmsp
```

This distinction matters when a consumer needs feature flags or display metadata. Use `getAppConfig()` for the complete static object. Use `getAppType()` when the application type must honor the current build's public environment value.

## Application Identity Model

The current identity model contains three application-level fields:

- **Type:** a machine-readable platform identifier.
- **Name:** a human-readable application name.
- **Domain:** the canonical application domain represented by the static configuration.

The module does not normalize, validate, or transform these fields. Any validation or platform-specific presentation belongs to the consuming layer or to another verified utility in the frontend core library.

## Feature Defaults

The static configuration currently enables two feature areas:

- **Announcements:** announcement surfaces are enabled by default.
- **Notifications:** notification surfaces are enabled by default.

These values are defaults, not a remote feature-flag service. The module does not provide setters, persistence, rollout rules, tenant overrides, or user-specific evaluation. Consumers that need dynamic enablement must layer that behavior outside this utility.

## Integration Guidance

### Selecting An Accessor

Use `getAppConfig()` when code needs more than the application type, such as the application name, domain, or feature defaults.

Use `getAppType()` when code only needs a platform discriminator and should respect `NEXT_PUBLIC_APP_TYPE` in a build-specific deployment.

Avoid duplicating the literal `openmsp` fallback in consumers. Keeping fallback behavior in this module ensures that browser embeds and server-oriented builds use the same default.

### Treating Configuration As Read-Only

`APP_CONFIG` is shared by reference. Consumers should read its values without mutating nested objects. Runtime mutation could make configuration observed by one consumer differ from the values observed by another consumer in the same page.

### Handling Build Environments

When adding or changing application variants:

1. Preserve the exact public environment member expression if build-time inlining is required.
2. Keep the fallback valid for non-Next React hosts.
3. Update the static identity object if the default application metadata changes.
4. Verify whether consumers use the static `app.type` value or the environment-aware `getAppType()` result.
5. Test both an environment with a configured value and a host without `process`.

## Error And Fallback Behavior

The module has no thrown application-level errors under its normal resolution paths:

| Condition | `getAppConfig()` | `getAppType()` |
| --- | --- | --- |
| Standard frontend build | Returns `APP_CONFIG`. | Returns the inlined or configured public environment value, or `openmsp`. |
| Public environment variable absent | Returns `APP_CONFIG`. | Returns `openmsp`. |
| Non-Next embed without `process` | Returns `APP_CONFIG`. | Catches the access failure and returns `openmsp`. |
| Remote configuration unavailable | Not applicable. | Not applicable. |

The fallback is especially important for embedded applications. The source comment notes that dismissal cookies are domain-scoped and an embed domain serves one platform's announcements, so the `openmsp` fallback is acceptable for that hosting mode.

## Testing Considerations

Tests for this module should focus on observable configuration contracts rather than implementation details:

- Confirm that `getAppConfig()` returns the expected application identity and feature defaults.
- Confirm that `getAppType()` returns a configured `NEXT_PUBLIC_APP_TYPE` value when present.
- Confirm that an empty or missing environment value resolves to `openmsp`.
- Confirm that execution remains safe when `process` is unavailable.
- Confirm that the static configuration remains stable across repeated accessor calls.
- Confirm that consumers do not rely on mutation of the returned object.

A useful integration matrix covers both bundler behavior and host behavior:

| Host Context | Environment Value | Expected Type |
| --- | --- | --- |
| Next or Webpack | `openmsp` | `openmsp` |
| Next or Webpack | Another supported public value | That configured value |
| Next or Webpack | Missing or empty | `openmsp` |
| Vite or CRA embed | Not available | `openmsp` |

## Design Constraints And Maintenance Notes

- The module is synchronous and side-effect free at import time apart from defining constants and functions.
- `APP_CONFIG` is a static stub configuration, not a server-backed configuration registry.
- `getAppType()` is intentionally narrower than `getAppConfig()` and may produce a value that differs from the static `APP_CONFIG.app.type` when a build supplies another public application type.
- The environment variable must remain public-safe because `NEXT_PUBLIC_` values are exposed to frontend bundles.
- The fallback should remain usable in browser-only embedding environments.
- Changes to this module should be documented alongside the consuming artifact version because the implementation is owned by the OpenFrame OSS Library.

## Dependency And Delivery Context

OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. Utils App Config is therefore delivered as part of that npm artifact rather than compiled as a local source file in this repository.

```mermaid
flowchart LR
    Library["OpenFrame OSS Library"] -->|"Publishes frontend core artifact"| Artifact["@flamingo-stack/openframe-frontend-core"]
    Artifact -->|"Consumed by apps/web"| Frontend["OpenFrame OSS Frontend"]
    Frontend -->|"Calls configuration accessors"| Module["Utils App Config"]
    Module -->|"Supplies identity and feature defaults"| Runtime["Frontend Runtime"]
```

When investigating a behavior change, inspect the application consumer and the pinned artifact reference together. The source implementation is maintained in the linked library file, while the runtime behavior is determined by how this repository's application calls the accessors and supplies its build environment.

## Summary

Utils App Config is the shared identity and feature-default boundary for the frontend. `APP_CONFIG` provides a typed static object, `getAppConfig()` exposes that object, and `getAppType()` provides a build-aware application type with a safe `openmsp` fallback. Its small surface makes it a foundational dependency for application identification without introducing network, lifecycle, or state-management complexity.
