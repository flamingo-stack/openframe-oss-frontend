# Build Fingerprinting

## Purpose

The Build Fingerprinting sub-module identifies the exact package inputs used to produce a build. It allows a consumer to distinguish a current local checkout from an older built copy, including builds made from uncommitted edits.

Source: [source-stamp.mjs](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/scripts/source-stamp.mjs)

## Fingerprint Model

```mermaid
flowchart LR
    Source["src files"] --> Inputs["Normalized input list"]
    Config["Build and shipped configuration"] --> Inputs
    Inputs --> Hash["SHA-256 source stamp"]
    Hash --> Built["dist/source-stamp.json"]
    Hash --> Checkout["sourceStamp checkout value"]
    Built --> Compare["Consumer freshness comparison"]
    Checkout --> Compare
    Compare --> Decision{{"Stamp matches?"}}
    Decision -->|"Yes"| Use["Use built copy"]
    Decision -->|"No"| Rebuild["Rebuild package"]
```

## Core Components

### `sourceStamp`

Builds a deterministic SHA-256 fingerprint. It includes every file under `src`, every file under `oxlint-config`, every file under `prettier-config`, and the existing files from the package’s build input list:

- `package.json`
- `tsup.config.ts`
- `tailwind.config.ts`
- `tsconfig.json`
- `tsconfig.declarations.json`

Paths are made relative to the package root, normalized to forward slashes, and sorted. Each path and the SHA-256 digest of its contents are included in the outer hash with separators. This makes both filenames and contents part of the stamp.

### `builtStamp`

Reads `dist/source-stamp.json` from a built package copy and returns its `stamp` value. Missing files, malformed JSON, or missing fields produce `null`, allowing callers to treat an unstamped copy as not verifiably current.

### Command-line mode

Without the `write` argument, the script prints the current source stamp. With `write`, it creates the `dist` directory when necessary and writes a newline-terminated JSON document containing the stamp.

## Freshness Contract

The package’s build writes the stamp into the distributed output. A consumer developing against a local checkout can compute `sourceStamp` from the checkout and compare it with `builtStamp` from the installed copy. A mismatch means that the built copy does not represent the current source or build configuration.

This is intentionally content-based rather than Git-based. File timestamps are unreliable after package copying, and uncommitted changes are still relevant to local development.

## Operational Guidance

- Run the write mode as part of the package build so every shipped copy carries a stamp.
- Treat `null` as unknown or stale rather than as a successful match.
- Include formatter and lint configuration changes in rebuild decisions because those directories are part of the fingerprint.
- Do not remove separators or path normalization from the hash construction: they prevent ambiguous concatenations and cross-platform differences.
