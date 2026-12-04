# Mobile Tests

The Mobile Tests module is the Android instrumentation-test suite for OpenFrame's mobile over-the-air (OTA) update system. It exercises persistent update state, bundle installation and cleanup, environment compatibility, trial launches, rollback behavior, manifest validation, signature verification, bundle handling, and update-decision logic on a real Android runtime.

The module is intentionally integration-oriented. Tests run with `AndroidJUnit4`, use the instrumented application context and cache directory, and validate behavior across filesystem boundaries and process-like object recreation rather than testing only isolated Java methods.

## Module Scope

Mobile Tests contains two focused test groups:

- **Update Store Instrumented Tests** validates the on-device update store and `OtaSession` lifecycle using temporary cache directories.
- **Shared OTA Instrumented Tests** runs the shared OTA fixture cases against Android's asset manager and security/runtime providers.

Detailed behavior is documented in this page because the supplied core components are the test classes themselves; no additional production test-support module is required to understand their orchestration.

The implementation under test belongs to the mobile core and mobile OTA areas. The tests are located under `apps/mobile/android/app/src/androidTest/java`, while the OTA production types referenced by the tests include `OtaSession` and `OtaState`.

## Architecture Overview

The test suite has two execution layers. The Android instrumentation layer supplies the device filesystem, application context, asset manager, cryptographic provider, and XZ runtime. The test cases then drive the update-store and shared OTA abstractions.

```mermaid
flowchart TD
    Runner["AndroidJUnit4 Runner"] --> StoreTests["Update Store Instrumented Tests"]
    Runner --> SharedTests["Shared OTA Instrumented Tests"]
    StoreTests --> Context["Target Application Context"]
    StoreTests --> Cache["Per-Test Cache Directory"]
    Cache --> UpdateStore["Update Store"]
    UpdateStore --> OtaSession["OtaSession"]
    OtaSession --> OtaState["OtaState"]
    SharedTests --> Assets["Android Asset Manager"]
    Assets --> SharedCases["Shared OTA Cases"]
    SharedCases --> Manifest["Manifest Validation"]
    SharedCases --> Bundle["Bundle Validation"]
    SharedCases --> Environment["Environment Validation"]
    SharedCases --> Decisions["Update Decisions"]
    SharedCases --> Keys["Key Identifier Checks"]
```

## Test Execution Model

Each test class is annotated with `@RunWith(AndroidJUnit4.class)`, so assertions execute on an Android device or emulator. This is important for the OTA suite because the runtime behavior is part of what is being tested:

- `UpdateStoreInstrumentedTest` uses `InstrumentationRegistry.getInstrumentation().getTargetContext().getCacheDir()` as an isolated test root.
- `SharedCasesInstrumentedTest` opens fixtures through the instrumented process's `AssetManager`.
- Android's security provider verifies signatures in the device environment, avoiding differences between the JVM provider and Android's Conscrypt implementation.
- XZ processing is exercised on ART, matching the production mobile runtime more closely than a local JVM test.

## Update Store Coverage

`UpdateStoreInstrumentedTest` creates a unique `update-store-<timestamp>` directory for every test and removes it recursively in teardown. The tests therefore do not depend on an existing application OTA directory and do not leak bundles or state between test methods.

### State Persistence

The state tests establish the persistence contract for the OTA state file:

- A new store returns `OtaState.EMPTY` without creating the OTA directory.
- A written state can be read by a newly constructed `UpdateStore`, proving that state survives object or process boundaries.
- The serialized JSON includes the schema, active version, pending version and attempts, and rejected versions.
- Malformed state content is treated as the empty state.
- An existing but unreadable state path is treated as an I/O error, not as a missing state file. The test also verifies that the built-in bundle remains the safe boot fallback in that case.

The test fixture uses Android's `AtomicFile` to inspect the persisted representation, making the expected on-disk contract explicit.

### Bundle Installation and Environment Matching

The helper methods create a minimal unpacked web bundle in the store's staging directory. Each bundle includes an `index.html` containing a serialized runtime environment and a representative `_next/static/chunk.js` file.

The installation tests verify that:

- A bundle becomes usable only after it is moved into the versioned bundles directory and its index is present.
- Staging content is removed after installation.
- A leftover directory without a valid index is replaced by a subsequent installation.
- A bundle built for a different shared host environment is not considered usable.
- Reinstalling the same version with the current environment replaces the incompatible copy.

This protects against serving a web bundle whose embedded configuration points at the wrong deployment.

### Boot, Trials, Rollback, and Cleanup

The tests model the OTA boot policy through `OtaSession`:

1. A pending version is booted as a trial when it is available and compatible.
2. Trial attempts are persisted on disk, including across newly constructed store and session objects.
3. A pending version that fails on the third launch is reverted, removed from the pending slot, and added to the bad-version list.
4. Missing or incompatible active and pending bundles are forgotten safely rather than retained as usable versions.
5. Stale cleanup preserves the active bundle, the bundle currently booted by the session, and the latest pending bundle, while removing unrelated versions and interrupted remnants.
6. The staging area can be wiped completely and recreated for another download.

The trial test is especially significant because it verifies the failure threshold across recreated objects rather than relying on in-memory counters.

```mermaid
flowchart LR
    State["Persisted OTA State"] --> Boot["OtaSession.boot()"]
    Boot --> Compatible{"Compatible Bundle?"}
    Compatible -->|"No"| Fallback["Use Built-In Bundle or Drop State"]
    Compatible -->|"Yes"| Trial["Boot Pending Bundle as Trial"]
    Trial --> Launches["Count Launches on Disk"]
    Launches --> Healthy["Trial Succeeds"]
    Launches --> FailureLimit{"Third Failed Launch?"}
    FailureLimit -->|"No"| Trial
    FailureLimit -->|"Yes"| Revert["Restore Active Version"]
    Revert --> Bad["Mark Pending Version Bad"]
    Healthy --> Cleanup["Remove Unneeded Bundles"]
    Bad --> Cleanup
```

## Shared OTA Coverage

`SharedCasesInstrumentedTest` is a thin Android adapter around the reusable `SharedCases` fixture runner. It obtains assets from the instrumentation context and passes the target application's cache directory to the shared case object.

The five test methods map one-to-one to the shared OTA contract areas:

| Test method | Responsibility |
| --- | --- |
| `manifestCases()` | Validates manifest parsing and manifest-level constraints. |
| `bundleCases()` | Validates unpacked or compressed bundle handling, including runtime extraction behavior. |
| `envCases()` | Validates embedded environment parsing and compatibility behavior. |
| `decisionCases()` | Validates whether an update should be accepted, rejected, booted, or rolled back. |
| `keyIds()` | Validates signing-key identifiers and key selection metadata. |

Keeping these cases in a shared runner allows the Android suite to verify the same OTA contract with Android-specific assets, providers, and filesystem behavior.

## Component Responsibilities

### `UpdateStoreInstrumentedTest`

This class is the end-to-end filesystem harness for update storage. Its helper methods create isolated homes, write fixture files, install minimal bundles, construct sessions with a built-in version and environment provider, and inspect the resulting store state. Its assertions cover both public behavior and important storage invariants such as `ota/state.json`, `ota/bundles/<version>`, and `ota/staging`.

### `SharedCasesInstrumentedTest`

This class supplies the Android runtime adapter for shared OTA cases. It does not duplicate manifest, bundle, environment, decision, or key logic. Instead, it binds `SharedCases` to Android's `AssetManager` and the target cache directory, then exposes each contract group as an individual JUnit test for reporting.

## Data and Storage Model

The tests establish the following conceptual layout beneath the per-test home directory:

```text
<cache>/update-store-<unique-id>/
└── ota/
    ├── bundles/
    │   └── <version>/
    │       ├── index.html
    │       └── _next/static/chunk.js
    ├── staging/
    │   └── <temporary download or unpacked bundle>
    └── state.json
```

The layout is verified indirectly through `UpdateStore` APIs and directly through filesystem assertions. The store treats the index page as a key validity signal, while `OtaState` records active, pending, attempted, and rejected versions.

## Failure Semantics

The suite distinguishes recoverable absence from operational failure:

- Missing state is a normal first-launch condition.
- Malformed state is reset to the empty state.
- An unreadable existing state path propagates an I/O failure.
- Missing bundle indexes cause versions to be forgotten.
- Environment mismatches make bundles unusable and eligible for replacement or removal.
- Repeated trial failure triggers rollback and bad-version tracking.
- Interrupted staging content is safe to wipe before another installation attempt.

This distinction prevents the update system from silently hiding storage corruption while still allowing normal first launch and incomplete-download recovery.

## Maintenance Guidance

When changing OTA persistence, bundle installation, environment injection, or boot decisions, update the corresponding `UpdateStoreInstrumentedTest` scenario first. Preserve the following testing properties:

- Use a unique cache root per test.
- Clean up the root in teardown, including nested files and directories.
- Exercise a newly constructed store or session when validating persistence.
- Keep environment fixtures explicit so compatibility failures are distinguishable from malformed bundles.
- Add shared contract cases to `SharedCases` when behavior must be validated across runtimes, then retain the Android adapter methods here.
- Keep assertions focused on externally observable boot, usability, persistence, and cleanup behavior.

## Source References

- [UpdateStoreInstrumentedTest.java](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/mobile/android/app/src/androidTest/java/ai/openframe/mobile/UpdateStoreInstrumentedTest.java)
- [SharedCasesInstrumentedTest.java](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/mobile/android/app/src/androidTest/java/ai/openframe/mobile/ota/SharedCasesInstrumentedTest.java)

The Mobile Tests module does not publish a runtime artifact. It validates the Android mobile application and its OTA support using the repository's instrumented test configuration.
