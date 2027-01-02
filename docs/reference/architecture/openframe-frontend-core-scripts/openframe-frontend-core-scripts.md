# Openframe Frontend Core Scripts

## Purpose

The Openframe Frontend Core Scripts module is the build and development-tooling layer consumed by `apps/web` from the `@flamingo-stack/openframe-frontend-core` package. It does not provide product UI directly. Instead, it makes the frontend package predictable to build, format, distribute locally, fingerprint, and deliver styles and icons efficiently.

The module is published by the OpenFrame OSS Library and consumed by OpenFrame OSS Frontend through the pinned prerelease package `@flamingo-stack/openframe-frontend-core@0.0.1124`. The source implementation is therefore maintained in the library repository, while the resulting scripts participate in this application’s development and build workflows.

## Architecture Overview

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend apps/web"] --> Package["OpenFrame Frontend Core package"]
    Package --> Format["Shared Prettier configuration"]
    Package --> Icons["Generated icon loaders"]
    Package --> Styles["Route and stylesheet tooling"]
    Package --> Snapshot["Local snapshot delivery"]
    Package --> Stamp["Source fingerprinting"]
    Icons --> Browser["On-demand icon modules"]
    Styles --> HTML["Route-aware HTML styles"]
    Snapshot --> LocalApps["Linked local applications"]
    Stamp --> Freshness["Stale-build detection"]
```

## Responsibilities

| Area | Responsibility | Primary runtime or build effect |
| --- | --- | --- |
| Formatting | Exposes a shared Prettier preset and Tailwind-aware class sorting | Keeps application formatting consistent across repositories |
| Icon generation | Converts generated icon barrel exports into one dynamic loader per icon | Avoids shipping the complete icon set for a page that uses only a few icons |
| Stylesheet delivery | Provides route-aware style declarations, complete-sheet loading, and stylesheet measurement types | Improves first paint while preserving styles after client navigation |
| Snapshot delivery | Publishes a local package snapshot and updates only applications belonging to the same library checkout | Makes local package iteration atomic and isolated between change sets |
| Source freshness | Hashes package inputs and records the hash in built distributions | Prevents consumers from using a stale local build |

## Sub-Module Documentation

The implementation is split into the following verified child pages:

- [Build Fingerprinting](openframe-frontend-core-scripts/build_fingerprinting/build_fingerprinting.md) documents `sourceStamp`, `builtStamp`, and the inputs included in the package fingerprint.
- [Icon Loaders](openframe-frontend-core-scripts/icon_loaders/icon_loaders.md) documents generated icon discovery, loader rendering, and name tables.
- [Snapshot Delivery](openframe-frontend-core-scripts/snapshot_delivery/snapshot_delivery.md) documents safe local publication and application synchronization.
- [Styles](openframe-frontend-core-scripts/styles/styles.md) documents formatting configuration, route styles, stylesheet measurement, and Tailwind content discovery.

## End-to-End Build Flow

```mermaid
flowchart TD
    Source["Library source and build configuration"] --> Stamp["Compute source stamp"]
    Source --> Icons["Read generated icon category indexes"]
    Icons --> Tables["Write icon loader and name tables"]
    Source --> Styles["Resolve route and stylesheet inputs"]
    Stamp --> Distribution["Built package distribution"]
    Tables --> Distribution
    Styles --> Distribution
    Distribution --> Consumer["apps/web consumes package"]
    Consumer --> Runtime["Browser loads route CSS and icons on demand"]
```

## Integration With OpenFrame OSS Frontend

The module is an upstream library surface rather than an application-owned implementation. The application uses the package’s exported configuration and scripts while the source files remain in the OpenFrame OSS Library repository. The package is consumed at the prerelease URL recorded in the repository ecosystem metadata, and the Rust-side application dependencies are separate from this JavaScript tooling layer.

For source-level details, each child page links to the exact OpenFrame OSS Library file supplied to this documentation run. Those links use the library repository because that is where the implementation is defined.

## Operational Considerations

- Run icon generation after changing the generated icon set. The generated output is derived from category `index.ts` files and should not be edited manually.
- Treat local snapshots as build artifacts. Use the snapshot workflow rather than copying package files directly, so changed files are replaced atomically and stale files are removed last.
- Rebuild when the source stamp differs. The stamp includes source, configuration, lint configuration, and formatter configuration inputs, not only committed Git state.
- Keep route-style fallback behavior intact. A deployment can serve a stylesheet from a previous build during a skew window, so the client loader retries through the live-build fallback address.

## Source Artifacts

The module is implemented by the `@flamingo-stack/openframe-frontend-core` artifact in the OpenFrame OSS Library. The repository consuming that artifact is [OpenFrame OSS Frontend](https://github.com/flamingo-stack/openframe-oss-frontend).
