# Icon Loading Utils

## Purpose

Icon Loading Utils is a shared utility area in OpenFrame Frontend Core for resolving and rendering icons by name. It supports persisted icon values, platform and provider identifiers, and social-link values without eagerly importing the complete icon catalog into the initial bundle.

The module supports two icon sources:

- Generated icons addressed by export names such as `ChartPieIcon`.
- Lucide icons addressed by kebab-case names such as `message-circle`.

The implementation is provided by the `@flamingo-stack/openframe-frontend-core` dependency consumed by OpenFrame OSS Frontend.

## Repository Structure

The module is located in the shared frontend component tree:

```text
openframe-oss-lib/openframe-frontend-core/src/components
└── chat-utils
    └── icon-loading-utils
        └── icon-loading-core
```

Icon Loading Utils contains 396 indexed components across its module area. The directly documented core component is Icon Loading Core, which contains 9 indexed components.

## Architecture Overview

Icon Loading Utils separates icon-name resolution from icon implementation loading. Name catalogs can be inspected independently, while the requested icon implementation is loaded only when it is needed for rendering.

```mermaid
flowchart LR
    Consumer["OpenFrame Consumer"] --> IconValue["Persisted or Runtime Icon Name"]
    IconValue --> Resolver["Icon Name Resolver"]
    Resolver --> GeneratedCatalog["Generated Icon Catalog"]
    Resolver --> LucideCatalog["Lucide Icon Catalog"]
    GeneratedCatalog --> GeneratedIcon["Generated Icon Component"]
    LucideCatalog --> LucideIcon["Lucide Icon Component"]
    GeneratedIcon --> Render["Rendered Icon"]
    LucideIcon --> Render
```

### On-Demand Loading Flow

```mermaid
sequenceDiagram
    participant Consumer as OpenFrame Consumer
    participant Resolver as Icon Resolver
    participant Catalog as Icon Name Catalog
    participant Loader as Icon Loader
    participant UI as Icon Surface

    Consumer->>Resolver: Provide icon source and name
    Resolver->>Catalog: Validate and resolve the name
    Catalog-->>Resolver: Return matching icon reference
    Resolver->>Loader: Load the implementation on demand
    Loader-->>Resolver: Return icon component
    Resolver->>UI: Render the resolved icon
```

## Core Components Documentation

### Icon Loading Core

Icon Loading Core is the central implementation module for name-based, on-demand icon resolution. It:

- Converts persisted icon data and platform-specific identifiers into renderable icon components.
- Supports both generated icons and Lucide icons.
- Keeps icon-name catalogs separate from icon implementations.
- Avoids importing the full icon catalog into the initial page bundle.
- Provides the resolution boundary used by higher-level icon utilities and UI components.

The implementation is maintained in the OpenFrame OSS Library in `openframe-frontend-core/src/components/chat/utils/icon-loading.tsx`. OpenFrame OSS Frontend consumes it through the pinned `@flamingo-stack/openframe-frontend-core` artifact at version `0.0.1124`.

## Design Notes

Icon Loading Utils is intentionally focused on resolution and loading rather than visual presentation. Components that need icon sizing, color, accessibility labeling, or layout remain responsible for applying those presentation concerns around the resolved icon component.