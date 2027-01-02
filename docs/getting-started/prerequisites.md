
# Prerequisites

This page lists what you need installed, configured, and accessible before working with the OpenFrame OSS Frontend repository (`flamingo-stack/openframe-oss-frontend`). The repository hosts three applications that share one codebase: the Next.js web app (`apps/web`), the Capacitor mobile shell (`apps/mobile`), and the Tauri desktop shell (`apps/desktop`). Follow this page before `./quick-start.md` or `./first-steps.md`.

> This repository is a multi-language workspace: TypeScript/Next.js for the web app, Rust for the desktop shell, and Java/Gradle for the Android side of the mobile shell. You do not need every toolchain unless you are working on that specific app.

## Required Software And Versions

| Tool | Version | Why It Is Needed | Applies To |
|---|---|---|---|
| Node.js | `26` (pinned in [`.nvmrc`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/.nvmrc)), Docker build uses `26.13.0-alpine3.24` | Runs the Next.js app, build scripts, and all npm tooling | web, mobile, desktop |
| npm | `>=11.11.0` (`devEngines.packageManager` in every `package.json`) | Workspace package manager; `onFail: "error"` enforces the minimum | web, mobile, desktop |
| Rust toolchain (rustc/cargo) | `rust-version = "1.90"` (from [`apps/desktop/src-tauri/Cargo.toml`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/desktop/src-tauri/Cargo.toml)) | Builds the Tauri desktop shell (`openframe_console` crate) | desktop |
| Tauri CLI | `^2.1.0` (`@tauri-apps/cli` devDependency in `apps/desktop/package.json`) | Runs `tauri dev` / `tauri build` | desktop |
| Bash | POSIX-compatible shell | Runs `scripts/build-web.sh` and related shell scripts | desktop, mobile |
| Java/JDK | Android Studio's bundled JBR (referenced as `/Applications/Android Studio.app/Contents/jbr/Contents/Home` in the Android build scripts) | Required by Gradle for Android builds | mobile (Android) |
| Xcode + `xcodebuild` | Current Xcode toolchain | Required for iOS archive/export scripts (`build-ios-*.sh`) | mobile (iOS) |
| TypeScript | `5.9.3` (web), `^6.0.3` (mobile devDependency) | Type-checking across the workspace | web, mobile |
| Firebase CLI | via `npm i -g firebase-tools` | Used by Android stage/dev scripts to push builds to Firebase App Distribution | mobile (Android, optional) |

Check the exact pinned dependency versions in the relevant `package.json` before installing: [`apps/web/package.json`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/package.json), [`apps/mobile/package.json`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/mobile/package.json), [`apps/desktop/package.json`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/desktop/package.json).

## Key npm Dependencies (Web App)

These are the load-bearing runtime dependencies declared in `apps/web/package.json`. You do not install these individually; `npm ci` resolves them, but knowing the versions helps you recognize whether your environment matches what CI uses.

| Package | Version | Role |
|---|---|---|
| `next` | `16.4.5` | Application framework |
| `react` / `react-dom` | `19.2.4` | UI runtime |
| `@flamingo-stack/openframe-frontend-core` | pinned preview build `@0.0.1124` (see below) | Shared UI, hooks, types, lint config |
| `react-relay` / `relay-runtime` / `relay-compiler` | `20.1.1` | GraphQL data layer against `/api/graphql` |
| `@tanstack/react-query` | `5.90.21` | REST / `/chat/graphql` data layer |
| `zustand` | `5.0.11` | Client state stores |
| `zod` | `4.6.6` | Schema validation |
| `oxlint` | `1.100.0` | Linting (see `apps/web/oxlint.config.mts`) |
| `vitest` | `5.0.5` | Unit tests |
| `typescript` | `5.9.3` | Type checking |

The single most important dependency to understand is `@flamingo-stack/openframe-frontend-core`, which this repository consumes from a pinned `pkg.pr.new` preview artifact published by the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) repository (npm edge, version `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`). `npm ci` will fail if this URL is unreachable, since it is not a registry package. The repository also pins `openframe_common` (`v0.0.77`) and `async_nats` (`0.53.1`, from a flamingo-stack fork of `nats.rs`) as Cargo dependencies for the desktop shell — see [`apps/desktop/src-tauri/Cargo.toml`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/desktop/src-tauri/Cargo.toml).

> No repository in the organization graph is currently recorded as consuming artifacts published by this repository (its `openframe_console` Cargo package). Index coverage is partial, so this is not proof that nothing does — see `../reference/architecture/ecosystem.md` for the current graph.

## System Requirements

- **Operating system for web development:** any OS that runs Node.js 26 and npm — Linux, macOS, or Windows (WSL recommended on Windows for the shell scripts under `apps/desktop/scripts` and `apps/mobile/scripts`, which are Bash).
- **Operating system for desktop (Tauri) builds:** macOS, Windows, or Linux, matching the target you build for. macOS-specific code paths exist in `apps/desktop/src-tauri/src/macos_un.rs` and `apps/desktop/src-tauri/src/macos_wake.rs`; Windows-specific code exists for COM notification activation (see the `windows`/`windows-core`/`winreg` dependencies in `Cargo.toml`).
- **Operating system for iOS builds:** macOS with Xcode installed (required by `xcodebuild` invocations in `apps/mobile/scripts/build-ios-dev.sh` and siblings).
- **Operating system for Android builds:** any OS that runs Android Studio and Gradle; the provided scripts assume a macOS path to the Android Studio JBR (`JBR="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`), so adjust `JAVA_HOME` accordingly on other platforms.
- **Disk space:** sufficient for `node_modules` across three app workspaces, plus Rust's `target/` build artifacts for the desktop shell and Gradle/Xcode build caches for mobile.
- **Network access:** required to reach the npm registry, the `pkg.pr.new` preview package host, the Cargo git dependencies (`github.com/flamingo-stack/nats.rs`, `github.com/flamingo-stack/openframe-oss-lib`), and (for mobile/desktop release builds) code-signing and distribution services.

## Account And Access Requirements

- **GitHub access** to `flamingo-stack/openframe-oss-frontend` (clone/push rights as needed) and, transitively, read access to `flamingo-stack/openframe-oss-lib` and `flamingo-stack/nats.rs`, since both are pulled as build dependencies.
- **OpenMSP Slack community** for project discussion and support — this organization does not use GitHub Issues or GitHub Discussions. Join at [openmsp.ai](https://www.openmsp.ai/) or via the [Slack invite link](https://join.slack.com/t/openmsp/shared_invite/zt-36bl7mx0h-3~U2nFH6nqHqoTPXMaHEHA).
- **A running OpenFrame backend / shared auth host** for the web app to authenticate against. The web app's runtime configuration expects `NEXT_PUBLIC_APP_MODE=oss-tenant` (or `saas-tenant` / `saas-shared`) plus a reachable backend for `/api/graphql` and `/chat/graphql` calls; none of these are bundled in this repository. Refer to your environment configuration for the actual host and credentials.
- **Firebase project access** (for mobile push notifications and distribution): a `google-services.json` per environment (`android/app/src/{prod,stage,dev}/google-services.json`) must be supplied out of band — these files are not committed. Without one, the Android build skips the Google Services plugin and push notifications will not work (see `apps/mobile/android/app/build.gradle`).
- **Android signing keystore access** (`ANDROID_UPLOAD_STORE_FILE`, `ANDROID_UPLOAD_STORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS`, `ANDROID_UPLOAD_KEY_PASSWORD`) for release Android builds — required by `apps/mobile/scripts/build-android-prod.sh` and referenced in `apps/mobile/android/app/build.gradle`.
- **Apple Developer / App Store Connect access** (team ID, provisioning) for iOS archive and TestFlight upload scripts such as `apps/mobile/scripts/build-ios-dev.sh`.
- **Tauri updater signing key** (`TAURI_SIGNING_PRIVATE_KEY`) if you need a shippable desktop build with updater artifacts, per the guidance in [`apps/desktop/Makefile`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/desktop/Makefile).
- **Container registry access** is not required for local development; CI publishes images to `ghcr.io/flamingo-stack/openframe-oss-frontend/openframe-oss-frontend` via the `release` and `test` workflows.

## Environment Variables

### Web App (`apps/web`)

Copy [`apps/web/.env.example`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/.env.example) to a local `.env` file and adjust as needed. All variables documented there:

| Variable | Default / Example | Purpose |
|---|---|---|
| `NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER` | `false` | Enables automatic devTicket detection/exchange for SSO auth |
| `NEXT_PUBLIC_AUTH_CHECK_INTERVAL` | `60000` | Milliseconds between authentication status checks |
| `NEXT_PUBLIC_APP_MODE` | `oss-tenant` | Selects `oss-tenant`, `saas-tenant`, or `saas-shared` mode |
| `NEXT_PUBLIC_GTM_CONTAINER_ID` | (empty) | Google Tag Manager container ID |
| `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` | (empty) | reCAPTCHA Enterprise public site key; unset is fine for OSS/local dev |
| `NEXT_PUBLIC_BREW_CASK` | (empty) | Homebrew cask name shown in the Add Device Brew command |
| `NEXT_PUBLIC_SUPABASE_HOST` | (empty, build default in `next.config.mjs`) | Supabase project host for direct image loads |
| `NEXT_PUBLIC_FEATURE_SCRIPT_SCHEDULE` | `false` | Feature flag for script scheduling |
| `NEXT_PUBLIC_PR_NUMBER_ENABLED` | `false` | Enables a PR-number field on the signup form for dev testing |

`PORT` is also read by the `dev` and `start` npm scripts (`next dev -p ${PORT:-3000}`, defaulting to `3000`).

### Desktop Shell (`apps/desktop`)

| Variable | Required For | Notes |
|---|---|---|
| `OPENFRAME_SHARED_HOST_URL` | `make build`, `make build-staged` | Baked into the binary at compile time; the `Makefile` fails fast with an error if unset for a shippable build |
| `OPENFRAME_VERSION` | optional | Stamps the reported app version instead of `tauri.conf.json`'s |
| `OPENFRAME_POSTHOG_KEY` / `OPENFRAME_POSTHOG_HOST` | optional | Analytics; unset means no analytics are baked in |
| `TARGET` | optional | Cross-compilation target triple |
| `BUNDLES` | optional | Restrict bundle output, e.g. `BUNDLES=app` for an unsigned `.app` |

### Mobile Shell (`apps/mobile`)

| Variable | Required For | Notes |
|---|---|---|
| `NEXT_PUBLIC_SHARED_HOST_URL` | all build scripts (`build-android-*.sh`, `build-ios-*.sh`) | The per-environment shared auth host; the scripts abort without it |
| `NEXT_PUBLIC_TENANT_HOST_URL` | optional | Pins a single tenant for dev/self-hosted builds |
| `NEXT_PUBLIC_APP_MODE` | build scripts default this to `saas-tenant` | Matches the web app's mode flag |
| `NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER` | dev lane only | Defaults `true` for the dev Android/iOS lanes |
| `NEXT_PUBLIC_MOBILE_APP_SCHEME` | iOS prod lane, Android prod lane | Must match the native OAuth callback scheme registration |
| `NEXT_PUBLIC_MOBILE_AUTH_UI` | optional | `login-only` (default) or `legacy` |
| `ANDROID_UPLOAD_STORE_FILE`, `ANDROID_UPLOAD_STORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS`, `ANDROID_UPLOAD_KEY_PASSWORD` | Android release signing | Checked by `apps/mobile/scripts/build-android-prod.sh`; may also come from `android/gradle.properties` or `~/.gradle/gradle.properties` |
| `VERSION_CODE`, `VERSION_NAME` | optional overrides | Android version stamping |
| `BUILD_NUMBER` | optional override | iOS `CURRENT_PROJECT_VERSION` |
| `SKIP_WEB`, `WEB_ONLY`, `SKIP_DISTRIBUTE`, `RELEASE`, `TESTER_GROUP`, `RELEASE_NOTES` | optional flags | Control individual build script behavior; see comments at the top of each script, e.g. `apps/mobile/scripts/build-android-stage.sh` |

> Never commit real credentials, keystores, or `google-services.json` files. Refer to your environment configuration or secret manager for actual values — none are included in this repository.

## Verification Commands

Run these after installing prerequisites to confirm your environment is ready. Use the command appropriate to the app(s) you plan to work on.

### Node, npm, and Git

```bash
node --version
npm --version
git --version
```

Confirm Node reports a `v26.x` line matching `.nvmrc`, and npm reports `11.11.0` or higher.

### Web App Setup Check

```bash
cd apps/web
npm ci
npm run type-check
npm run lint
npm test
```

`npm run type-check` runs `tsc --noEmit`; `npm run lint` runs `oxlint .` using the rules defined in `apps/web/oxlint.config.mts`; `npm test` runs `vitest run` plus the Node-based tests in `src/lib/*.test.mjs` and `lint-rules/*.test.mjs`.

### Desktop Shell (Rust / Tauri) Check

```bash
rustc --version
cargo --version
cd apps/desktop
make lint
```

`make lint` runs `cargo fmt --all -- --check` and `cargo clippy --all-targets -- -D warnings` after staging a placeholder web bundle, so it does not require a full frontend build first. See [`apps/desktop/Makefile`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/desktop/Makefile) for the full target list, including `make build`, `make test`, and `make clean`.

### Mobile Shell Check

```bash
cd apps/mobile
npm ci
npm test
```

`npm test` runs the OTA-related Node test suites (`scripts/ota.test.mjs`, `scripts/ota-fixtures.test.mjs`, `scripts/ota-stamp.test.mjs`).

For Android, confirm Gradle can resolve before attempting a real build:

```bash
cd apps/mobile/android
./gradlew --version
```

For iOS, confirm Xcode's command-line tools are available:

```bash
xcodebuild -version
```

### Docker (Web App Container Build)

```bash
docker --version
```

The web app's production image is built from [`apps/web/Dockerfile`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/Dockerfile), which pins `node:26.13.0-alpine3.24` for both the builder and runner stages. You do not need Docker for local `npm run dev`, but it mirrors what CI publishes to `ghcr.io/flamingo-stack/openframe-oss-frontend/openframe-oss-frontend`.

## Next Steps

Once these prerequisites are satisfied, continue to `./quick-start.md` to get the web app (and, if needed, the mobile or desktop shells) running locally, or `./introduction.md` for a higher-level overview of the project. For ongoing contribution standards, see `../development/contributing/guidelines.md`.
