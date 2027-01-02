# Openframe Frontend Core Assets And Fixtures

## Purpose

The **Openframe Frontend Core Assets And Fixtures** module provides packaged visual assets and test fixtures for the OpenFrame frontend core library. It contains:

- A runtime asset module for distributing inline visual resources.
- Test-only fixtures for validating chat, playbook, and record-link contracts served by an OpenFrame hub.

The module is maintained in the OpenFrame OSS Library at:

`openframe-oss-lib/openframe-frontend-core/src/assets`

It is consumed by applications using the `@flamingo-stack/openframe-frontend-core` package, including this repository’s web application.

## Module Structure

| Component | Source Area | Role |
| --- | --- | --- |
| Assets | `src/assets/assets` | Provides packaged visual assets for frontend UI |
| Chat Protocol Hub Contracts Fixtures | `src/assets/chat-protocol-hub-contracts-fixtures` | Loads and verifies hub-served protocol fixtures for integration and compatibility tests |

The module contains 10 indexed components in total: one asset component and nine fixture components.

## Architecture Overview

The module separates runtime resources from test support. Assets are compiled into the frontend-core package, while fixtures interact with configured hub endpoints only during test execution.

```mermaid
flowchart TD
    Library["OpenFrame OSS Library"] --> Assets["Assets"]
    Library --> Fixtures["Chat Protocol Hub Contracts Fixtures"]
    Assets --> Package["Frontend Core Package"]
    Fixtures --> TestSupport["Integration and Compatibility Tests"]
    Package --> WebApp["Web Application"]
    TestSupport --> Hub["OpenFrame Hub"]
```

## Assets

The Assets component currently exposes one public constant:

| Source | Export | Purpose |
| --- | --- | --- |
| `src/assets/sad-flamingo.ts` | `SAD_FLAMINGO_SVG_DATA_URI` | Inline SVG data URI for the sad flamingo illustration |

The illustration is used by the “Don’t set it up alone” modal. Because the SVG is represented as a data URI, consumers can assign it directly to an image source without configuring a static-file route, host-asset path, or additional network request.

```mermaid
flowchart LR
    SourceFile["sad-flamingo.ts"] --> ExportedAsset["SAD_FLAMINGO_SVG_DATA_URI"]
    ExportedAsset --> FrontendCore["Frontend Core Package"]
    FrontendCore --> Modal["Don't set it up alone modal"]
    Modal --> Browser["Browser Image Renderer"]
```

The Assets component has no service, state store, fetch client, or runtime initialization.

## Chat Protocol Hub Contracts Fixtures

The Chat Protocol Hub Contracts Fixtures component provides test-only access to canonical contracts served by the OpenFrame hub. It does not duplicate contract files in the frontend package. Instead, it:

- Loads the `hub-contracts` manifest once per test process.
- Downloads named JSON contract files from the configured hub.
- Verifies each response using the SHA-256 digest recorded in the manifest.
- Parses chat, playbook, and record-link contracts into strongly typed values.
- Expands named chat stream references into stream arrays.
- Provides a safe empty chat-wire value for tests that must load without available contracts.
- Fails clearly for incomplete configuration, missing manifest entries, failed requests, malformed stream references, and digest mismatches.

This component is test support only and is not intended for application runtime use.

```mermaid
sequenceDiagram
    participant Test as Integration Test
    participant Fixture as Contract Fixture
    participant Hub as OpenFrame Hub
    participant Parser as Typed Contract Parser

    Test->>Fixture: Request contract fixture
    Fixture->>Hub: Load hub-contracts manifest
    Hub-->>Fixture: Manifest and digests
    Fixture->>Hub: Download named contract
    Hub-->>Fixture: Contract JSON
    Fixture->>Fixture: Verify SHA-256 digest
    Fixture->>Parser: Parse verified contract
    Parser-->>Fixture: Typed contract value
    Fixture-->>Test: Return fixture data
```

## Core Components Documentation

Detailed component documentation is available in the module structure for:

- **Assets** — documents `SAD_FLAMINGO_SVG_DATA_URI`, its data-URI delivery model, and its use by the frontend modal.
- **Chat Protocol Hub Contracts Fixtures** — documents manifest loading, contract retrieval, digest verification, typed parsing, stream expansion, and test-only usage.

The fixture implementation is maintained in the OpenFrame OSS Library under:

`openframe-oss-lib/openframe-frontend-core/src/chat-protocol/__fixtures__/hub-contracts.ts`

## Design Boundaries

- Runtime UI code should consume packaged asset exports rather than recreate inline illustrations.
- Test code should use the hub contract fixture utilities rather than maintain duplicate protocol fixtures.
- Asset loading is local and synchronous from the consumer’s perspective.
- Fixture loading is network-backed, validated, and limited to test workflows.
- Changes to hub-served contract formats should be reflected in the fixture parser and its compatibility tests.