# Mobile Tests

The Mobile Tests module is the Android instrumentation-test suite for the mobile application's over-the-air (OTA) update subsystem. It validates persistent update state, bundle installation and cleanup, environment matching, trial launches, rollback behavior, and shared OTA fixtures that must run against Android's device security and compression implementations.

The module contains two test entry points:

- `UpdateStoreInstrumentedTest`, which exercises the Android file-backed update store together with `OtaSession`.
- `SharedCasesInstrumentedTest`, which adapts shared OTA cases to the Android instrumentation environment.

The production OTA implementation is documented in [Mobile OTA](mobile-ota.md).

## Scope And Position In The Mobile System

Mobile Tests does not implement update behavior. It verifies the collaboration between the Android storage adapter and the OTA domain model. The tests run inside the target application's Android process, use the target app's cache directory for isolation, and access Android assets and platform cryptography through instrumentation.

```mermaid
flowchart LR
    TestRunner["Android Instrumentation Runner"] --> StoreTests["UpdateStore Instrumented Test"]
    TestRunner --> SharedTests["Shared Cases Instrumented Test"]
    StoreTests --> UpdateStore["UpdateStore"]
    StoreTests --> OtaSession["OtaSession"]
    SharedTests --> SharedCases["Shared OTA Cases"]
    UpdateStore --> FileSystem["App Cache OTA Files"]
    OtaSession --> OtaModel["OTA State And Decision Model"]
    SharedCases --> OtaModel
    SharedCases --> AndroidRuntime["Android Security And XZ Runtime"]
```

### Test Components

| Component | Role | Primary concerns |
| --- | --- | --- |
| `UpdateStoreInstrumentedTest` | End-to-end instrumentation tests for `UpdateStore` and `OtaSession` | State persistence, bundle lifecycle, environment validity, stale cleanup, trial counting, and fallback behavior |
| `SharedCasesInstrumentedTest` | Android adapter for reusable OTA cases | Manifest, bundle, environment, decision, and key-ID compatibility |
| `UpdateStore` | File-backed store under test | Atomic state storage, staging, bundle placement, index lookup, and cleanup |
| `OtaSession` | OTA lifecycle collaborator | Boot selection, trial accounting, readiness, pending updates, and rollback |
| `SharedCases` | Shared fixture runner | Executes cases supplied through Android assets and a cache-backed workspace |

## Test Environment And Isolation

Each `UpdateStoreInstrumentedTest` creates a unique directory below the target context's cache directory. The store receives that directory as its root and creates an `ota` subtree only when a write or staging operation requires it. This prevents tests from modifying the application's real OTA directory and makes the test suite safe to run repeatedly on the same device.

The test lifecycle is:

1. `@Before` obtains the target application's cache directory.
2. A directory named with `update-store-` and a monotonic timestamp is created.
3. `UpdateStore` is constructed with that directory.
4. `@After` recursively removes the temporary directory and all generated bundle files.

The shared-case adapter uses the instrumentation context's asset manager for fixture input and the target context's cache directory for temporary output. This lets the same semantic cases run with Android's actual runtime providers instead of only JVM substitutes.

```mermaid
flowchart TD
    Before["Create Unique Cache Workspace"] --> Construct["Construct UpdateStore"]
    Construct --> Execute["Run One Instrumented Test"]
    Execute --> Assert["Assert State And Filesystem Effects"]
    Assert --> Cleanup["Recursively Delete Workspace"]
    Cleanup --> Isolated["Next Test Starts Empty"]
```

## UpdateStore Instrumented Test

`UpdateStoreInstrumentedTest` uses a small set of helpers to express OTA scenarios:

- `installBundle` writes an `index.html` containing an environment script and a static chunk into staging, then calls `store.install`.
- `session` creates an `OtaSession` with built-in version `1.2.0`, the expected environment element, and the test store.
- `state` builds an `OtaState` from active and pending versions, attempt count, and bad versions.
- `hasPage` checks whether a bundle has a readable index.
- `write` creates parent directories and writes UTF-8 fixture data.

The fixture environment is deliberately embedded in the generated page. Tests also use a second host value to represent a bundle produced by a different environment. This verifies that a bundle can exist on disk while remaining unusable for the current application build.

### State Persistence And Error Semantics

The state tests establish three distinct outcomes:

1. A first launch returns `OtaState.EMPTY` without creating the OTA directory.
2. A valid state survives construction of a new `UpdateStore`, proving that it can be read by a later process. The expected JSON includes schema, active version, pending version and attempts, and bad versions.
3. A malformed state file is treated as empty, while an existing but unreadable state file is reported as an I/O error rather than being mistaken for first launch.

The unreadable-state case also checks the session consequence: the built-in bundle boots, the session is not live, and the state is not silently replaced.

```mermaid
flowchart TD
    Read["Read state.json"] --> Exists{{"File exists?"}}
    Exists -->|"No"| Empty["Return EMPTY"]
    Exists -->|"Yes"| Parse{{"Parses successfully?"}}
    Parse -->|"Yes"| Valid["Return Persisted State"]
    Parse -->|"No"| Malformed["Return EMPTY"]
    Parse -->|"Read failure"| Error["Propagate IOException"]
    Error --> Builtin["Session Boots Built-In Bundle"]
```

### Bundle Installation And Usability

The installation tests model a verified bundle after unpacking:

1. A versioned directory is created below staging.
2. The directory receives an index page and a static asset.
3. `store.install` moves the directory into the versioned bundles directory.
4. The staging directory is no longer present.
5. The bundle is usable only when its index contains the current environment element.

A pre-existing directory is removed before installation. This covers both interrupted removal, represented by a stale file without an index, and replacement of a bundle created with a different environment. The tests therefore distinguish physical presence from a valid, current bundle.

```mermaid
sequenceDiagram
    participant Test as Test Fixture
    participant Store as UpdateStore
    participant Disk as OTA File System
    participant Session as OtaSession
    Test->>Store: Create staging version directory
    Store->>Disk: Write index and static asset
    Test->>Store: Install unpacked version
    Store->>Disk: Remove old bundle directory
    Store->>Disk: Rename staging directory into bundles
    Test->>Session: Check isUsable(version)
    Session->>Store: Read version index
    Store-->>Session: Index bytes or no index
    Session-->>Test: Usable only for matching environment
```

### Staging And Stale Bundle Cleanup

The staging test verifies that `wipeStaging` removes the complete work area, including partial archives and partially unpacked nested files, and then recreates the staging directory so it is immediately usable again.

The stale-directory test verifies retention rules while an OTA trial is active. After four bundles are installed, the test records one active version and one pending version, boots the pending version, and downloads a newer pending version. Cleanup must retain:

- The active bundle.
- The bundle currently served by the WebView.
- The latest pending bundle.

Older or otherwise unneeded directories must be removed. Cleanup must never remove the directory currently used by the session.

### Environment Mismatch During Boot

A bundle built with another environment is not merely rejected at installation time. The boot test verifies that it is discarded when encountered during session startup:

- The mismatched active bundle is not selected.
- A usable pending bundle is booted.
- The mismatched bundle is dropped without being marked bad.
- Subsequent stale cleanup removes its directory.
- The usable bundle remains available.

This protects the WebView from loading a page configured to communicate with the wrong host.

## Trial, Confirmation, And Rollback Coverage

The trial test verifies that update attempts are durable across process instances. A pending bundle is selected on the first launch and the attempt counter is written before the bundle is used. A recreated activity in the same process runs the already selected version without counting another attempt.

The scenario then creates two fresh sessions to represent later launches:

1. First launch selects the pending version and records one attempt.
2. Recreated activity continues using that version without another attempt.
3. Second process launch selects it again and records two attempts.
4. Third launch reverts to the active version and marks the pending version bad.
5. Stale cleanup removes the bad bundle and retains the active bundle.

The test also verifies that a pending version whose index disappears from disk is forgotten at boot rather than added to the bad list. This is different from a bundle that repeatedly fails its trial: a missing bundle is invalid state to discard, not a failed update to blacklist.

```mermaid
stateDiagram-v2
    [*] --> Active
    Active --> Trial: "Pending usable bundle selected"
    Trial --> Trial: "Another process launch, attempts below limit"
    Trial --> Active: "Ready notification confirms bundle"
    Trial --> Reverted: "Launch limit reached"
    Reverted --> Active: "Pending version marked bad"
    Trial --> Active: "Pending index disappears"
    Reverted --> [*]
    Active --> [*]
```

## Shared OTA Cases On Android

`SharedCasesInstrumentedTest` is intentionally thin. It obtains:

- An `AssetManager` from the instrumentation context.
- The target application's cache directory.
- A `SharedCases` instance configured with an asset-opening function and temporary workspace.

Each test delegates one category to the shared case runner:

| Test method | Delegated case category | Compatibility concern |
| --- | --- | --- |
| `manifestCases` | Manifest parsing and validation | Android execution of manifest fixtures |
| `bundleCases` | Bundle verification and extraction | Device-side bundle and compression behavior |
| `envCases` | Environment element handling | Exact page environment matching |
| `decisionCases` | Update decision rules | Consistent selection and rejection semantics |
| `keyIds` | OTA key identifier behavior | Signature and key lookup compatibility |

The class runs with `AndroidJUnit4`. Its purpose is to execute the shared cases in the environment where production behavior matters: Android's security provider verifies signatures, and Android Runtime supplies the XZ implementation used by the application. The source comment specifically contrasts this with JVM execution, where the signature encoding/provider behavior differs.

```mermaid
flowchart LR
    Assets["Instrumentation Assets"] --> Shared["SharedCases"]
    Cache["Target Cache Directory"] --> Shared
    Shared --> Manifest["Manifest Cases"]
    Shared --> Bundle["Bundle Cases"]
    Shared --> Environment["Environment Cases"]
    Shared --> Decisions["Decision Cases"]
    Shared --> Keys["Key ID Cases"]
    Android["Android Security Provider And ART"] --> Bundle
    Android --> Keys
```

## Behavioral Contract Captured By The Module

The tests collectively define the following contract for mobile OTA updates:

- Missing state is a valid empty initial condition.
- Malformed state is recoverable as empty state, but an existing unreadable state is an operational error.
- State writes are durable and atomic from the store's perspective.
- Bundles become candidates only after their directories are moved into place.
- A readable index is required for a bundle to be usable.
- The current environment must be present in the bundle's index.
- Staging can be fully wiped and recreated.
- Active, booted, and pending bundles are protected from stale cleanup.
- Trial attempts are persisted before loading the trial bundle and are counted across processes, not activity recreation.
- Repeated unsuccessful trials eventually revert and mark the candidate bad.
- A missing pending index is dropped without blacklisting the version.
- Android instrumentation is required for provider-sensitive signature and compression cases.

## Running And Maintaining The Tests

Run these tests as Android instrumentation tests rather than ordinary JVM unit tests. The suite depends on `AndroidJUnit4`, `InstrumentationRegistry`, the target application's cache directory, Android `AtomicFile`, the device security provider, and Android Runtime behavior.

When adding a scenario:

1. Give it an isolated filesystem workspace through the existing setup lifecycle.
2. Use version strings and environment elements that exercise the intended state transition.
3. Assert both the session result and the persisted filesystem state when a transition crosses a process boundary.
4. Distinguish a missing, malformed, unusable, and unreadable artifact; they have different production meanings.
5. For provider-sensitive behavior, add or extend a shared case and expose it through `SharedCasesInstrumentedTest`.
6. Clean up every temporary file through the existing teardown path.

The test names are behavioral documentation: preserve their scenario-oriented style when extending coverage so failures explain the OTA contract without requiring implementation details.

## Limitations And Boundaries

The provided Mobile Tests components do not define the OTA algorithms themselves, network download transport, signature verification implementation, or WebView startup code. They validate those behaviors through `UpdateStore`, `OtaSession`, shared cases, and the Android runtime. For implementation details, consult the [Mobile OTA](mobile-ota/mobile-ota.md) module documentation and the production classes referenced by these tests.
