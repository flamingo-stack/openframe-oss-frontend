# Ticket Types Updatestoreinstrumentedtest

## Purpose

The Ticket Types Updatestoreinstrumentedtest module is the Android mobile-shell slice that validates and exposes OpenFrame's native update, authentication, file, notification, and external-navigation behavior. Despite its position under the ticket-types tree, the supplied components are primarily mobile runtime infrastructure and OTA update tests rather than ticket-domain presentation code.

The module has two boundaries:

- **Android application boundary:** Capacitor plugins, the main Activity, application initialization, token lifecycle, notifications, background actions, and native file transfer.
- **OTA update boundary:** signed manifest validation, bundle download and unpacking, environment injection, version decisions, state persistence, trial rollback, and cleanup.

The instrumented tests run on Android because signature verification and XZ handling must use the device runtime and its security provider. They also exercise filesystem behavior in the app cache without touching the production OTA directory.

## Architecture Overview

```mermaid
flowchart TD
    AppStart["Android application start"] --> MainActivity["MainActivity"]
    AppStart --> Application["OpenFrameApplication"]
    MainActivity --> NativeUpdate["NativeUpdate"]
    MainActivity --> NativePlugins["Capacitor native plugins"]
    Application --> TokenLifecycle["Token lifecycle"]
    Application --> PushNotifications["Push notifications"]
    NativeUpdate --> UpdateChecker["Update checker"]
    UpdateChecker --> Manifest["Signed manifest"]
    UpdateChecker --> BundleReader["Verified bundle reader"]
    UpdateChecker --> EnvCopy["Built-in environment copy"]
    UpdateChecker --> OtaSession["OTA session decisions"]
    OtaSession --> UpdateStore["Update store"]
    UpdateStore --> OtaState["Persistent OTA state"]
    OtaState --> MainActivity
    PushNotifications --> ActionReceiver["Notification action receiver"]
    ActionReceiver --> ActionWorker["Notification action worker"]
    ActionWorker --> TokenLifecycle
    ActionWorker --> TenantGateway["Tenant GraphQL gateway"]
    NativePlugins --> WebView["Capacitor WebView"]
```

## Runtime Responsibilities

### Application Initialization

`OpenFrameApplication` performs process-level setup before an Activity is necessarily available. It installs lifecycle observers for token refresh, initializes OTA observers, and creates notification channels. This is important for cold-start notification delivery, where Firebase or WorkManager can run without a WebView.

`MainActivity` registers the app-local Capacitor plugins before bridge initialization. It asks `NativeUpdate` which bundle should boot and supplies that directory as the Capacitor server path. A recreated Activity keeps the bundle already running, while a fresh launch resolves the normal boot decision.

### Native Authentication

`NativeAuthPlugin` preserves the frontend's shared `NativeAuth` contract across Android and iOS. Its major flows are:

1. Launch OAuth in a Chrome Custom Tab.
2. Receive the `com.openframe.app://auth` deep link.
3. Exchange a development ticket through the fixed HTTPS `/oauth/dev-exchange` endpoint.
4. Read, store, refresh, or clear token pairs through `TokenLifecycle`.
5. Gate token reads and biometric enablement with one strong biometric prompt.
6. Report real Android safe-area insets to the WebView.

`TokenPair` is the common representation for bridge payloads, storage blobs, and response headers. It merges partial rotations without erasing the token half that was not returned.

`TokenLifecycle` is a process singleton with a single-threaded state queue. It provides single-flight refresh, session epochs that prevent stale in-flight responses from restoring ended sessions, explicit refresh failure taxonomy, and a delayed retry for refresh requests whose outcome is unknown. Refresh clients deliberately have no cookie jar, do not follow redirects, and use one-shot request bodies to prevent implicit POST replay.

### Native Files

`NativeFilesPlugin` implements file operations that a Capacitor WebView cannot reliably provide:

- `pickFiles` uses the Android document picker, copies selections into per-file cache directories, and returns staged paths.
- `uploadFile` streams a staged file to a presigned URL and deletes the staged copy after a successful response.
- `downloadFile` streams to the public Downloads collection on Android 10 and later. Older versions use a staged file and a share chooser.

File names are reduced to one safe path component, uploads accept only files below the plugin's staging root, and large files are never buffered in memory.

### External Navigation

`ExternalLinksPlugin` opens ordinary external HTTP and HTTPS pages in a Custom Tab. App URLs, store hosts, non-web schemes, and links handled by a verified default application remain with the system or Capacitor. On Android 11 and later, the plugin uses `FLAG_ACTIVITY_REQUIRE_NON_BROWSER` and `FLAG_ACTIVITY_REQUIRE_DEFAULT` to avoid an unwanted chooser.

### Notifications and Background Actions

`OpenFrameMessagingService` delegates Firebase behavior to the Capacitor messaging service, retracts stale notifications, suppresses banners while the WebView is foregrounded, and renders data-only pushes while the app is backgrounded.

`PushNotifications` owns notification identity, channels, content intents, approval actions, inline replies, retractions, progress states, and outcome replacement. The notification identity is the server notification ID, allowing a retraction or action outcome to update the original tray entry.

`NotificationActionReceiver` validates an action and transfers it to expedited WorkManager work. It trims open-ended payload values to stay within WorkManager's serialized data budget. `NotificationActionWorker` refreshes an already-held session without prompting for biometrics, checks the notification recipient, builds a tenant-host GraphQL mutation, and maps gateway responses into retryable, terminal, sign-in, or update-required notification outcomes. A small durable ledger prevents an inline reply from being sent twice after an at-least-once worker retry.

## OTA Update Pipeline

```mermaid
flowchart LR
    CheckRequest["Update check"] --> SharedHost["Compiled shared HTTPS host"]
    SharedHost --> ManifestFetch["Fetch mobile manifest"]
    ManifestFetch --> ManifestVerify["Verify canonical Base64 and ECDSA"]
    ManifestVerify --> PayloadValidate["Validate version, bridge level, size, hash, and URL"]
    PayloadValidate --> Decision["OtaSession decision"]
    Decision --> Nothing["No update"]
    Decision --> Drop["Drop obsolete state"]
    Decision --> Download["Download signed archive"]
    Download --> HashAndUnpack["Verify size, SHA-256, and archive contents"]
    HashAndUnpack --> CopyEnv["Copy built-in window environment"]
    CopyEnv --> Install["Move bundle into place"]
    Install --> Pending["Mark pending"]
    Pending --> Boot["Boot on next launch"]
    Boot --> Trial["Trial attempt"]
    Trial --> Ready["Page reports ready"]
    Trial --> Rollback["Third launch rollback"]
```

### Manifest and Key Verification

`UpdateChecker` uses the compiled shared host and compiled OTA public keys. It does not use the WebView's tenant host. The manifest is capped at 64 KiB, fetched without credentials, and accepted only over HTTPS.

`Manifest` validates a signed envelope in a fixed order:

- JSON object and required string fields.
- Canonical standard Base64 for payload and signature.
- A key ID present in the compiled key set.
- Strict short-form DER encoding for an ECDSA signature.
- ECDSA verification using SHA-256.
- Payload format, semantic version, positive bridge level, positive size, lowercase SHA-256, and an HTTPS URL ending in the expected archive name.

`Base64Strict` rejects whitespace, non-canonical padding, invalid alphabet characters, and non-zero unused bits. `OtaKeys` accepts only the expected P-256 SPKI encoding and derives IDs from the SPKI SHA-256 digest.

### Bundle Verification and Environment Isolation

The archive is downloaded into `staging`, bounded by the signed size, and passed through the verified bundle reader. The resulting directory must contain an `index.html`. `EnvCopy` rejects a bundle that already contains `window.__ENV`, requires a `<head>`, and inserts the environment element extracted from the built-in bundle. This prevents an OTA archive from replacing the deployment environment of the installed binary.

`BundleRemoval` deletes `index.html` first, then recursively removes children and directories. This makes an interrupted deletion distinguishable from a complete bundle: a directory without its index cannot be mistaken for a usable bundle.

### State, Trials, and Cleanup

`OtaState` is an immutable state model persisted as schema version 1. It tracks:

- `active`: the last confirmed OTA bundle.
- `pending`: the bundle being tried.
- `attempts`: trial launches for the pending bundle.
- `bad`: recent versions that must not be downloaded again.

The state rules reject invalid versions and impossible attempt counts. Missing or malformed state is treated as empty, while an existing state file that cannot be read is surfaced as an I/O error. A pending bundle is tried twice; on the third launch it is marked bad and the active bundle is restored. Bundles at or below the built-in version, bundles without an index, and bundles carrying the wrong environment are forgotten.

`UpdateStoreInstrumentedTest` verifies the filesystem contract, including atomic state persistence, malformed-state handling, bundle installation, replacement of stale directories, environment mismatch cleanup, complete staging wipes, stale-directory retention, cross-process trial counting, rollback, and missing-index recovery.

## Instrumented Test Strategy

### Isolated Filesystem Fixtures

Each `UpdateStoreInstrumentedTest` test creates a unique home directory below the target app cache using `System.nanoTime()`. The fixture creates synthetic bundles containing an `index.html` and a JavaScript chunk, then installs them through the real store. Cleanup recursively removes the test home in `@After`.

This isolation ensures that tests can simulate interrupted downloads, stale directories, malformed state, and multiple process instances without mutating the app's production OTA directory.

### Shared Cross-Runtime Cases

`SharedCasesInstrumentedTest` delegates five suites to `SharedCases` using Android assets and the target cache directory:

- **Manifest cases:** envelope, key, signature, and payload validation.
- **Bundle cases:** archive size, digest, extraction, and content validation.
- **Environment cases:** environment extraction and insertion rules.
- **Decision cases:** update, drop, pending, and rollback state transitions.
- **Key ID cases:** stable public-key identity derivation.

Running these cases on Android specifically validates Conscrypt's signature behavior and the ART runtime's XZ implementation, complementing JVM-side tests without duplicating their assumptions.

## Representative State Transitions

```mermaid
stateDiagram-v2
    [*] --> BuiltIn
    BuiltIn --> PendingTrial: verified bundle installed
    PendingTrial --> PendingTrial: launch attempt one or two
    PendingTrial --> Active: page reports ready
    PendingTrial --> BuiltIn: third launch
    PendingTrial --> Bad: trial rollback
    Bad --> BuiltIn: remove failed bundle
    Active --> PendingTrial: newer verified bundle installed
```

## Operational Invariants

- The WebView never chooses an OTA path, download URL, or version directly; the native shell makes those decisions.
- An OTA bundle cannot supply its own deployment environment.
- A bundle is usable only when its directory and index file are present and its environment matches the built-in bundle.
- A refresh response cannot overwrite a newer login or a session that has ended.
- Background notification actions never trigger a biometric prompt; they either use an in-memory session or ask the user to open the app.
- Native file uploads can read and delete only plugin-staged files.
- Notification actions are bounded, authenticated, recipient-checked, and safe against duplicate worker execution.

## Component Reference

| Area | Components | Responsibility |
| --- | --- | --- |
| Activity and setup | `MainActivity`, `OpenFrameApplication` | Bridge registration, boot directory selection, process initialization |
| Authentication | `NativeAuthPlugin`, `TokenLifecycle`, `TokenPair` | OAuth, token custody, refresh, biometric bridge |
| Files and links | `NativeFilesPlugin`, `ExternalLinksPlugin` | Native picker, streaming transfer, safe external navigation |
| Notifications | `OpenFrameMessagingService`, `PushNotifications`, `NotificationActionReceiver`, `NotificationActionWorker` | FCM delivery, tray actions, background GraphQL mutations |
| OTA orchestration | `NativeUpdatePlugin`, `UpdateChecker` | WebView update API, manifest and archive retrieval |
| OTA format | `Manifest`, `OtaKeys`, `Base64Strict`, `Version`, `Bytes` | Signed format and primitive validation |
| OTA content | `EnvCopy`, `BundleRemoval` | Environment isolation and safe deletion |
| OTA state | `OtaState`, `OtaSession`, `UpdateStore` | Trial lifecycle, persistence, installation, cleanup |
| Tests | `UpdateStoreInstrumentedTest`, `SharedCasesInstrumentedTest` | Android filesystem and cross-runtime verification |

## Source Files

The implementation files described here are verified in the repository:

- [UpdateStoreInstrumentedTest.java](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/mobile/android/app/src/androidTest/java/ai/openframe/mobile/UpdateStoreInstrumentedTest.java)
- [SharedCasesInstrumentedTest.java](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/mobile/android/app/src/androidTest/java/ai/openframe/mobile/ota/SharedCasesInstrumentedTest.java)
- [MainActivity.java](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/mobile/android/app/src/main/java/ai/openframe/mobile/MainActivity.java)
- [NativeUpdatePlugin.java](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/mobile/android/app/src/main/java/ai/openframe/mobile/NativeUpdatePlugin.java)
- [UpdateChecker.java](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/mobile/android/app/src/main/java/ai/openframe/mobile/UpdateChecker.java)
