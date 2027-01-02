
# Testing

OpenFrame OSS Frontend is a monorepo-style app repository (`flamingo-stack/openframe-oss-frontend`) containing a Next.js web app (`apps/web`), a Tauri desktop shell (`apps/desktop`), and a Capacitor mobile shell (`apps/mobile`). Each app owns its own test suite and its own runner, matched to what that app actually needs to verify: Vitest and Node's built-in test runner for the web app's TypeScript logic, `node --test` for the mobile shell's OTA (over-the-air) update scripts, and JUnit plus Android instrumented tests for the mobile shell's native Android code. There is no shared top-level test command across apps; tests are run per-app, from that app's directory.

This document covers how tests are organized, how to run them locally and in CI, how to write new ones following the existing conventions, and what the repository currently enforces (and does not enforce) around coverage.

## Test Structure And Organization

Tests live next to the code they exercise rather than in a separate top-level `tests/` tree. The layout differs by app because each app has a different runtime surface to verify.

### Web App (`apps/web`)

The web app mixes two kinds of automated checks:

| Kind | Pattern | Runner | Command |
|---|---|---|---|
| Component/TypeScript unit tests | `src/**/*.test.ts`, `src/**/*.test.tsx` | Vitest, `jsdom` environment | `npm run test` (via `vitest run`) inside `apps/web` |
| Node-native script tests | `src/lib/*.test.mjs`, `lint-rules/*.test.mjs` | Node's built-in test runner (`node --test`) | `npm run test:node` inside `apps/web` |

The split exists because `src/lib/*.test.mjs` files import `node:test` directly and would fail if Vitest tried to collect them; Vitest's `include` in `apps/web/vitest.config.mts` is deliberately restricted to `.ts`/`.tsx` files so the two runners never compete for the same files.

Key configuration, from `apps/web/vitest.config.mts`:

- `environment: 'jsdom'` — the core library barrel (`@flamingo-stack/openframe-frontend-core`) reaches for browser globals at module scope even in non-component modules, so `jsdom` is required even for logic-only tests.
- `setupFiles: ['./vitest.setup.ts']` — shared setup run before every test file.
- `process.env.TZ = 'UTC'` is set at the top of the config, before workers start, because some assertions render a time (for example the ticket tables' title tooltips) and were recorded in UTC; a developer machine on UTC+2 would otherwise see a two-hour shift.
- `resolve.alias['@']` points to `apps/web/src`, matching the app's own import alias.
- `server.deps.inline` includes `@flamingo-stack/openframe-frontend-core` so the core library is run through Vite's resolver rather than Node's raw ESM loader — the library's bundle imports Next.js entry points extensionlessly (`next/link`, `next/navigation`), which Node rejects under plain ESM but Vite resolves the same way the Next.js build does.

Lint rules also carry their own tests: `apps/web/lint-rules/*.test.mjs` test the custom oxlint rules registered in `apps/web/lint-rules/index.mjs` (`component-shape`, `form-label-scale`, `no-graphql-folder`, `react-hook-form-needs-no-memo`, `relay-visit-key`). These run under `test:node` alongside the `src/lib` script tests, not under Vitest.

### Mobile App (`apps/mobile`)

The mobile shell's OTA (over-the-air update) logic is pure Node.js and is tested with the built-in runner, declared directly in `apps/mobile/package.json`:

```json
"test": "node --test scripts/ota.test.mjs scripts/ota-fixtures.test.mjs scripts/ota-stamp.test.mjs"
```

These exercise the packing, signing and fixture-generation scripts under `apps/mobile/scripts/` (`ota-pack.mjs`, `ota-stamp.mjs`, `ota-keygen.mjs`, `ota-verify.mjs`, `ota-fixtures.mjs`, `ota-tar.mjs`, `ota-env.mjs`, `ota-error.mjs`).

The Android native shell has two further, independent layers, both under `apps/mobile/android/app/src`:

| Layer | Location | Runner | Purpose |
|---|---|---|---|
| JVM unit tests | `src/test/java/ai/openframe/mobile/**` | JUnit (Gradle `test` task) | Pure logic: token lifecycle timing, OTA bundle/manifest/env/decision checks, check-schedule timing |
| Shared cross-runtime cases | `src/sharedTest/java/ai/openframe/mobile/ota/SharedCases.java` | Shared by both JVM and instrumented tests | One case runner reads JSON fixtures from `apps/mobile/ota/fixtures` and replays manifest, bundle, env, decision and key-ID cases identically on both runtimes |
| Android instrumented tests | `src/androidTest/java/ai/openframe/mobile/**` | `AndroidJUnit4`, runs on a device or emulator | Filesystem-backed `UpdateStore` behavior and the `SharedCases` suite running against the device's real security provider (Conscrypt) and ART's XZ implementation |

The reason the same cases run twice (JVM and instrumented) is explicit in the test sources: signature verification and XZ decompression must be validated on the actual Android runtime, since the JVM's `SunEC` provider accepts DER signatures that Conscrypt on-device refuses. `SharedCasesInstrumentedTest.java` reads fixtures from Android assets; the JVM equivalent reads the same fixtures as classpath resources — both delegate to the one `SharedCases` class so the cases themselves are not duplicated.

`UpdateStoreInstrumentedTest.java` is the most detailed example of the filesystem-fixture pattern used for Android instrumented tests: each test method creates a private, uniquely named home directory under the target app's cache dir (`"update-store-" + System.nanoTime()`), builds synthetic OTA bundles inside it, and runs real `UpdateStore` operations (install, trial counting, rollback, stale-directory cleanup) against that isolated directory. An `@After` method recursively deletes the test's home directory, so tests never touch the production OTA directory and never leak state between runs.

### Desktop App (`apps/desktop`)

No test files or test script are present in the material available for `apps/desktop`; `apps/desktop/package.json` defines `build`, `dev` and `web:placeholder` scripts but no `test` script. Desktop coverage currently rides on the Rust crate's own toolchain conventions (`apps/desktop/src-tauri/Cargo.toml`) and on the shared web export it bundles (built by `build:web`/`build:export`), which is exercised indirectly through the web app's own test suite.

## Architecture Of The Test Surfaces

```mermaid
flowchart TD
    Web["apps/web"] --> VitestTests["src/**/*.test.ts(x) — Vitest + jsdom"]
    Web --> NodeTests["src/lib/*.test.mjs, lint-rules/*.test.mjs — node --test"]
    Mobile["apps/mobile"] --> OtaScriptTests["scripts/ota*.test.mjs — node --test"]
    Mobile --> AndroidJVM["android/app/src/test — JUnit"]
    Mobile --> AndroidInstrumented["android/app/src/androidTest — AndroidJUnit4"]
    AndroidJVM --> SharedCases["android/app/src/sharedTest/.../SharedCases.java"]
    AndroidInstrumented --> SharedCases
    SharedCases --> Fixtures["apps/mobile/ota/fixtures (JSON cases)"]
    Desktop["apps/desktop"] -. "no test script recorded" .-> Desktop
```

## Running Tests

All commands are run from the relevant app directory; there is no repository-root test command.

### Web App

```bash
cd apps/web
npm ci
npm run test          # vitest run ; then runs test:node
npm run test:watch    # vitest, watch mode only
npm run test:node     # node --test src/lib/*.test.mjs lint-rules/*.test.mjs
```

`npm run test` (defined in `apps/web/package.json` as `"test": "vitest run && npm run test:node"`) runs both suites in sequence: Vitest first, then the Node-native tests. A failure in either stage fails the whole command. Use `test:watch` (`vitest`, interactive) while iterating on a single test file, and switch to `test:node` directly when iterating on `src/lib/*.test.mjs` or a lint rule.

Related checks that commonly run alongside tests in this repository, also from `apps/web`:

```bash
npm run lint          # oxlint .
npm run lint:ci       # import-cycle check + oxlint with the CI ruleset
npm run type-check    # tsc --noEmit
npm run format        # prettier --check .
```

### Mobile App — Node Scripts

```bash
cd apps/mobile
npm ci
npm run test          # node --test scripts/ota.test.mjs scripts/ota-fixtures.test.mjs scripts/ota-stamp.test.mjs
```

### Mobile App — Android

JVM unit tests and instrumented tests are run through the Android Gradle toolchain rooted at `apps/mobile/android` (`apps/mobile/android/build.gradle`, `apps/mobile/android/app/build.gradle`). The JVM suite (`src/test/java`) runs without a device; the instrumented suite (`src/androidTest/java`) requires a connected device or emulator, since it exercises the platform's real security provider and filesystem. Consult `apps/mobile/android/app/build.gradle` for the flavor dimensions (`prod`, `stage`, `dev`) a given Gradle invocation targets — both JVM and instrumented test sources are wired into every flavor through the module's `sourceSets` block, which also pulls `apps/mobile/ota/fixtures` in as JVM test resources and Android test assets.

### CI

`.github/workflows/test.yml` (workflow name "Openframe Test") runs on pull requests targeting `main` and on `merge_group` events. Its `changes` job uses `dorny/paths-filter` to decide, per pull request, whether the `web`, `desktop` or `shared_fixtures` path groups changed; the `build_image` job then builds and (on a PR carrying the `build` label) pushes a Docker image for `apps/web`, and runs a Trivy vulnerability scan (`.github/steps/trivy`) against that image for `pull_request` events. That workflow builds and scans the container image — it does not itself invoke `npm run test`; the per-app `npm run test` / `npm test` commands above are the ones to run locally and are what a contributor is expected to have passing before opening a pull request. `.github/workflows/release.yml` builds the same `apps/web` export, the desktop legs, and the mobile OTA bundle for tagged releases, again without running the test scripts itself.

Because there is no repository-level CI test job wired to `npm run test`, treat the per-app commands above as the authoritative local gate before pushing: `cd apps/web && npm run test`, `cd apps/mobile && npm run test`, and the Android Gradle test tasks for native mobile changes.

## Writing New Tests

### Web App Conventions

- **Location and naming**: colocate a test with the module it covers, named `<module>.test.ts` or `<module>.test.tsx`, anywhere under `apps/web/src`. Vitest's `include` glob (`src/**/*.test.ts`, `src/**/*.test.tsx`) picks these up automatically; no registration step is needed.
- **Choosing Vitest vs. `node --test`**: if the new test needs to import `node:test` directly, or if it is adjacent to the existing `src/lib/*.test.mjs` suite testing a standalone script, use a `.test.mjs` file under `src/lib` and rely on `npm run test:node`. Everything else — component tests, hooks, TypeScript utility logic — should be a `.test.ts`/`.test.tsx` file under Vitest.
- **Environment assumptions**: because `environment: 'jsdom'` is global for the Vitest config, a new test does not need to opt into a DOM environment itself; it also means a test that imports anything from `@flamingo-stack/openframe-frontend-core` will pull in that library's browser-global expectations, so prefer importing only the narrow module you need rather than the full package barrel where practical.
- **Timezone-sensitive assertions**: if a new test renders or asserts on a formatted date/time, rely on the config's `process.env.TZ = 'UTC'` rather than hardcoding a timezone offset — this keeps the test's behavior identical in CI and on a developer's local machine.
- **Setup code**: put cross-test setup in `apps/web/vitest.setup.ts` rather than duplicating `beforeAll`/`beforeEach` boilerplate in every file, since that file is already wired as `setupFiles` for every Vitest run.
- **Import-path alias**: use the `@/` alias (resolved to `apps/web/src` in `vitest.config.mts`) for internal imports inside tests, matching how the application code itself imports.
- **Lint-rule tests**: a new oxlint rule added to `apps/web/lint-rules/index.mjs` should carry its own `<rule-name>.test.mjs` file beside the rule implementation, following the existing pattern used by `component-shape.mjs`, `form-label-scale.mjs`, `no-graphql-folder.mjs`, `react-hook-form-needs-no-memo.mjs` and `relay-visit-key.mjs`.

### Mobile Node Script Conventions

- New OTA script logic under `apps/mobile/scripts/` should get a companion `<script>.test.mjs` file and be added to the `node --test` invocation listed in `apps/mobile/package.json`'s `test` script (currently `scripts/ota.test.mjs scripts/ota-fixtures.test.mjs scripts/ota-stamp.test.mjs`). Node's test runner requires each file to be explicitly named on that command line; simply adding a new `.test.mjs` file will not be picked up unless it is added to that script entry.

### Android Conventions

Follow the existing split by what the test needs from the runtime:

- **Pure logic with no Android framework dependency** (timing math, parsing, state-machine transitions) belongs in `src/test/java/ai/openframe/mobile/...` as a plain JUnit test, matching examples like `NativeUpdateCheckTimingTest.java` (`CheckSchedule` timing, manifest URL construction) and `TokenLifecycleLostRotationTest.java` (refresh/retry timing windows).
- **Filesystem-backed behavior that a plain JVM test can still exercise without a device** — for example the `BundleCheck` byte/size/hash refusal logic in `BundleCheckTest.java`, or `BundleReaderTest.java`'s archive-reading cases, which use a `TemporaryFolder` JUnit rule and a `BundleReader.Sink` test double — stays in `src/test/java` as well.
- **Logic whose correctness depends on the Android runtime itself** (signature verification against the device's security provider, XZ decompression on ART, real app-cache filesystem paths) belongs in `src/androidTest/java/ai/openframe/mobile/...`, annotated `@RunWith(AndroidJUnit4.class)`. Follow the `UpdateStoreInstrumentedTest` pattern: create a uniquely named scratch directory under the target context's cache dir in an `@Before` method, and recursively delete it in an `@After` method, so tests never touch the real `ota` working directory and never interfere with each other when run in sequence.
- **Cases meaningful on both runtimes** (manifest validation, bundle cases, env cases, decision cases, key-ID derivation) should be added to `SharedCases.java` under `src/sharedTest/java/ai/openframe/mobile/ota`, driven by JSON fixtures under `apps/mobile/ota/fixtures`, rather than duplicated separately into `src/test` and `src/androidTest`. Both `SharedCasesInstrumentedTest.java` (device) and its JVM counterpart then simply delegate to the shared case methods (`manifestCases()`, `bundleCases()`, `envCases()`, `decisionCases()`, `keyIds()`). Add a new fixture-driven case by extending the relevant JSON fixture file rather than hand-writing a new Java assertion, keeping the two runtimes checking identical inputs and identical expected outcomes.

### General Guidance Across Apps

- Keep new tests close to the file under test; the repository does not use a separate mirrored test tree for any of its three apps.
- Prefer the narrowest runner that already covers your module's layer (Vitest for web TypeScript/TSX, `node --test` for standalone Node scripts, JUnit for Android JVM logic, instrumented `AndroidJUnit4` only when the Android runtime itself is part of what needs verifying).
- When a change touches shared OTA fixtures (`apps/mobile/ota/fixtures` or `apps/desktop/src-tauri/src/{install-command,notification-click}.json`), be aware that `.github/workflows/test.yml`'s `changes` job tracks a dedicated `shared_fixtures` path group specifically because both a web unit test and a Rust consumer read those files — changing one side without checking the other can silently break the other runtime's test.

## Coverage Requirements

No coverage threshold, coverage reporter configuration, or coverage-gating CI step is present in the material verified for this repository: `apps/web/vitest.config.mts` does not configure a `coverage` block, `apps/web/package.json`'s `devDependencies` does not list a coverage provider (such as `@vitest/coverage-v8` or `@vitest/coverage-istanbul`), and `.github/workflows/test.yml` does not invoke a coverage command or enforce a coverage gate — its `build_image` job builds and scans the Docker image, not the test suite.

In the absence of an enforced numeric threshold, the practical expectation is functional: every new module that can be tested at the narrowest applicable layer (see "Writing New Tests" above) should ship a corresponding test file, and a pull request that changes behavior in `apps/web/src`, `apps/mobile/scripts`, or `apps/mobile/android/app/src` should keep the existing suite for that area green (`npm run test` in `apps/web`, `npm run test` in `apps/mobile`, and the relevant Gradle test task for Android changes). Refer to your environment configuration or the repository's contribution guidelines (see the contributing guidelines document) for any coverage policy adopted after this document was generated.

## Where Testing Fits In The Wider Repository

This repository publishes `openframe_console` (cargo, `0.1.0`) and consumes `@flamingo-stack/openframe-frontend-core` (npm) and `openframe_common` (cargo) from the OpenFrame OSS Library, plus `async_nats` from the NATS Rust Client. No other repository in the graph is currently recorded as consuming this repository's published artifact, and coverage of the wider graph is partial — an empty consumer list does not prove nothing depends on this repository, only that nothing fresh was indexed. Because `@flamingo-stack/openframe-frontend-core` is pulled from a `pkg.pr.new` preview build pin rather than a stable registry release, a test failure inside `apps/web`'s Vitest suite after a dependency bump is often the fastest signal that the pinned core-library build changed behavior the web app's tests already encode — check `apps/web/package.json`'s dependency line for that package before assuming the regression is local.

For the overall repository architecture this test suite protects, see the architecture documentation; for environment and local setup needed before running these commands, see the environment and local-development setup documentation.
