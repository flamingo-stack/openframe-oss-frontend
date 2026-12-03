# Mobile Ota

The Mobile Ota module is the Android-side validation, staging, and lifecycle state layer for OpenFrame mobile over-the-air web bundles. It deliberately keeps security-sensitive decisions deterministic and independent of network or filesystem I/O wherever possible. The module validates signed release metadata, constrains downloaded bundle contents, copies the binary's environment configuration into the staged page, tracks trial boots, and identifies safe-to-remove stale bundles.

The implementation lives under `apps/mobile/android/app/src/main/java/ai/openframe/mobile/ota`. Its Android callers are part of the mobile application layer represented by the Mobile Core module; this document focuses on the OTA primitives themselves.

## Responsibilities

The Mobile Ota module provides five related responsibilities:

1. **Release validation** — parse and validate a signed manifest, its ECDSA signature, its canonical Base64 fields, and its payload metadata.
2. **Bundle safety** — define the accepted version, URL, size, digest, archive, and extracted-entry constraints used by the updater.
3. **Runtime configuration isolation** — copy `window.__ENV` from the built-in application page into an OTA page so a downloaded bundle cannot replace the binary's environment.
4. **Trial and rollback state** — select which bundle boots, count trial attempts, confirm successful trials, remember bad versions, and preserve the currently served directory.
5. **Portable compatibility utilities** — supply strict Base64 decoding, bounded stream reads, SHA-256 and hexadecimal helpers, byte searching, and deterministic recursive deletion order for the app's minimum Android API level.

## Architecture Overview

The module is organized as small, composable Java classes. Manifest validation uses the local JSON parser and cryptographic key registry; state transitions consume a caller-provided usability predicate rather than performing I/O themselves. Archive extraction and download orchestration are outside the supplied OTA package, but they use the error codes and metadata contracts defined here.

```mermaid
flowchart LR
    Release["Signed OTA release"] --> Manifest["Manifest verification"]
    Keys["Embedded P-256 keys"] --> Manifest
    Manifest --> Payload["Validated payload metadata"]
    Payload --> Download["Download and archive staging"]
    Download --> Env["Environment injection"]
    Env --> State["Trial state resolution"]
    State --> WebView["WebView bundle boot"]
    WebView --> Confirm["Trial confirmation"]
    Confirm --> State
    State --> Cleanup["Stale bundle cleanup"]
    Helpers["Bytes, Base64, Version"] --> Manifest
    Helpers --> Env
    Helpers --> State
```

## Component Map

| Component | Responsibility |
| --- | --- |
| `Base64Strict` | Decodes only canonical standard Base64 with correct padding and zero unused bits. |
| `BundleRemoval` | Produces a deletion order that removes a bundle's root `index.html` before its remaining files and directories. |
| `Bytes` | Provides ASCII conversion, lowercase hexadecimal encoding, SHA-256 construction, bounded stream reads, and literal byte-array search. |
| `EnvCopy` | Extracts the built-in `window.__ENV` script and inserts it immediately after the staged page's `<head>` tag. |
| `Manifest` | Verifies the JSON envelope, key selection, strict DER ECDSA signature, and release payload fields. |
| `OtaKeys` | Validates P-256 SPKI encoding, derives stable key identifiers, and builds an immutable public-key map. |
| `OtaState` | Models active, pending, and bad versions and implements pure boot, confirmation, download, rollback, and cleanup transitions. |
| `Version` | Accepts and compares canonical three-part numeric versions. |

## Manifest Verification

`Manifest.verify` is the trust boundary for release metadata. It performs checks in this order:

1. Parse the manifest bytes as a JSON object.
2. Read `keyId`, `payload`, and `signature` as strings.
3. Decode the payload and signature using `Base64Strict`.
4. Resolve `keyId` in the build's public-key map.
5. Reject any signature that is not strict, short-form DER containing two shortest-form positive INTEGERs.
6. Verify the payload with `SHA256withECDSA`.
7. Parse and validate the signed payload.

The payload format is version `1`. Its required fields are:

| Field | Constraint |
| --- | --- |
| `format` | JSON number whose textual form is exactly `1`. |
| `version` | Canonical `x.y.z` version accepted by `Version`. |
| `bridgeLevel` | Positive whole number from `1` through `Integer.MAX_VALUE`. |
| `url` | HTTPS URL with no query or fragment, ending in `openframe-mobile-{version}.tar.xz`. |
| `size` | Positive whole number. |
| `sha256` | Exactly 64 lowercase hexadecimal characters. |

Unknown payload fields are ignored, which allows compatible metadata extensions without changing the accepted core contract. Invalid envelope, key, signature, or payload conditions become an `OtaError` with a specific code rather than leaking provider-specific cryptographic behavior.

```mermaid
flowchart TD
    Start["Manifest bytes"] --> Parse["Parse JSON envelope"]
    Parse --> Base64["Decode canonical Base64"]
    Base64 --> Key["Find key by keyId"]
    Key --> Der["Check strict DER signature"]
    Der --> Verify["Verify ECDSA over payload"]
    Verify --> Payload["Validate format and release fields"]
    Payload --> Accepted["Accepted payload"]
    Parse --> Rejected["Reject with OtaError"]
    Base64 --> Rejected
    Key --> Rejected
    Der --> Rejected
    Verify --> Rejected
    Payload --> Rejected
```

### Key Management

`OtaKeys.keyId` computes the first 16 lowercase hexadecimal characters of SHA-256 over the SubjectPublicKeyInfo DER bytes. `OtaKeys.of` accepts one or more keys, restricts each to the one supported 91-byte P-256 named-curve, uncompressed-point encoding, and returns an unmodifiable map keyed by the derived identifier. This makes key rotation possible while keeping the manifest's key reference short and unambiguous.

### Strict Signature Handling

The Android cryptographic provider is not treated as the format validator. `Manifest.isStrictDer` rejects long-form lengths, trailing bytes, missing INTEGERs, negative INTEGERs, and unnecessary leading zeroes before the provider sees the signature. `Manifest.verifies` treats provider exceptions as verification failure, producing the same refusal outcome across providers.

## Bundle Preparation and Environment Isolation

`EnvCopy` enforces that an OTA page inherits runtime configuration from the built-in page:

- `element` finds the first literal `<script>window.__ENV` and its following `</script>` in the built-in HTML.
- `assertTarget` rejects a staged page that already contains the environment script or lacks a literal `<head>` tag.
- `insert` places the trusted element immediately after `<head>`.
- `copy` performs extraction followed by insertion.
- `carries` checks whether a page contains the expected element byte-for-byte.

All operations are byte-based. They do not parse or normalize HTML, so the release pipeline's exact injected form is preserved. The order of checks is intentional: a built-in page without the script reports `NO_ENV`; a staged page that carries its own script reports `HAS_ENV`; and a staged page without `<head>` reports `NO_HEAD`.

```mermaid
sequenceDiagram
    participant Updater
    participant Builtin as "Built-in page"
    participant Staged as "Staged OTA page"
    Updater->>Builtin: Extract window.__ENV script
    Builtin-->>Updater: Trusted script bytes
    Updater->>Staged: Check no environment script
    Updater->>Staged: Check literal head tag
    Updater->>Staged: Insert script after head
    Staged-->>Updater: Environment-bound bundle page
```

`BundleRemoval` addresses partial deletion safety. `order` adds the bundle root's `index.html` first when it exists, recursively visits all other children, and appends each directory after its descendants. `remove` calls `File.delete` in that order. If deletion stops midway, the root is less likely to remain a plausible complete bundle because its identifying entry point has already been removed.

## State Model

`OtaState` stores four values:

- `active`: the confirmed OTA version, or `null` for the built-in bundle.
- `pending`: the downloaded version awaiting confirmation, or `null`.
- `attempts`: the number of trial boots for `pending`.
- `bad`: the oldest-to-newest bounded list of versions that must not be downloaded again.

The state is serialized as schema `1`. A pending value is represented as an object containing its version and attempt count. Invalid or malformed persisted state safely parses as `OtaState.EMPTY`.

```mermaid
stateDiagram-v2
    [*] --> Builtin
    Builtin --> Trial: applyDownloaded
    Active --> Trial: applyDownloaded
    Trial --> Active: applyReady
    Trial --> Trial: resolveBoot and attempts below limit
    Trial --> Bad: resolveBoot after maximum attempts
    Bad --> Active: newer usable release selected
    Active --> Builtin: applyDrop
    Trial --> Active: applyNothing clears unbooted pending
```

### Boot Resolution

`resolveBoot` applies the following rules before the WebView loads:

1. Discard active and pending versions that are not newer than the built-in version.
2. Discard versions for which the supplied `Usable.test` predicate returns false.
3. Remove bad versions that are no longer newer than the built-in version.
4. If a pending version has already reached `MAX_TRIAL_ATTEMPTS` (`2`), mark it bad, clear it, and revert to the active version.
5. If no pending version remains, boot the active version without trial mode.
6. Otherwise increment the pending attempt count and boot it as a trial.

The method returns a `Boot` record containing the next persisted state, selected version, trial flag, and any version reverted during this resolution. The built-in bundle is represented by a `null` selected version.

### State Transitions

- `applyDownloaded` records a newly downloaded version as pending with zero attempts.
- `applyReady` promotes a pending version to active only when the page reports that it booted that exact version as a trial.
- `applyDrop` clears active and pending selections but preserves the bad list.
- `applyNothing` clears an unbooted pending version when the release response still describes the active version; it does not clear the bundle currently running as a trial.
- `markBad` appends a version while removing an older duplicate and retaining only the newest `MAX_BAD` (`20`) entries.
- `staleDirectories` returns bundle directory names that are not active, pending, or currently booted. This prevents cleanup from deleting the directory that still serves the WebView.

## Validation Errors and Retry Semantics

`OtaError.Code` distinguishes envelope and cryptographic failures from content and download failures. `isContentRefusal` identifies content that matched the signed metadata but is structurally unacceptable, including invalid XZ or TAR content, invalid entry types or names, duplicates, a missing index, and environment injection violations. Such a version can be marked bad. Size and SHA-256 mismatches are treated as download faults and can be retried rather than permanently rejecting the release version.

The module's archive-facing error codes are defined here even though the supplied components do not include the archive reader. This keeps the downloader's failure classification aligned with state management.

## Compatibility and Defensive Limits

`Bytes.readAtMost` reads an `InputStream` into memory while returning `null` as soon as the byte limit would be exceeded. It avoids newer `InputStream` APIs above the app's minimum Android API level. `Bytes.sha256` relies on the platform-required SHA-256 algorithm and converts unexpected absence into an illegal state. `Bytes.indexOf` performs literal byte searching without charset conversions.

`Base64Strict` rejects non-multiple-of-four input, invalid alphabet characters, misplaced padding, and nonzero unused bits in the final Base64 digit. It accepts the empty string as an empty byte array. `Version` accepts only three dot-separated ASCII numeric components, disallows leading zeroes in multi-digit components, limits each component to nine digits, and compares numerically rather than lexically.

## Testing Guidance

The module is designed for table-driven and direct unit testing:

- Test canonical and non-canonical Base64 separately, including padding and unused-bit cases.
- Verify manifest failures by stage: malformed JSON, noncanonical encoding, unknown key, malformed DER, invalid signature, and each payload field.
- Test environment-copy outcomes in their documented order: `NO_ENV`, `HAS_ENV`, and `NO_HEAD`.
- Test deletion ordering with a root index, nested files, and nested directories.
- Exercise every `OtaState` transition at zero, one, and maximum trial attempts, including unusable and built-in versions.
- Round-trip `OtaState.toJson` through `parse`, and verify malformed or unsupported schema input returns `EMPTY`.
- Test version comparisons around leading zeroes, component boundaries, and equal versions.

The mobile test tree contains OTA-focused instrumented tests, including shared cases for the update store. The implementation source can be reviewed in the repository at [Mobile Ota Java sources](https://github.com/flamingo-stack/openframe-oss-frontend/tree/main/apps/mobile/android/app/src/main/java/ai/openframe/mobile/ota).

## Operational Invariants

Maintainers should preserve these invariants when changing the module:

- A manifest is trusted only after canonical decoding, key lookup, strict DER validation, and ECDSA verification.
- A payload URL must identify the version-specific archive over HTTPS and cannot move the archive name into a query or fragment.
- An OTA page cannot supply its own `window.__ENV`; the binary's environment is authoritative.
- A trial cannot become active unless the reported boot version equals the pending version and the boot was a trial.
- A bundle that is currently serving the WebView must never be selected by `staleDirectories` for deletion.
- Bad-version history is bounded but never cleared by ordinary download or drop operations.
- State-transition methods remain pure with respect to external I/O; callers own persistence, downloads, extraction, and usability checks.
