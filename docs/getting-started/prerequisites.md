## Prerequisites

This page lists what you need installed, configured, and accessible before working with **OpenFrame OSS Frontend** (`flamingo-stack/openframe-oss-frontend`). It covers three application surfaces that live in this monorepo:

- `apps/web` — the Next.js console (the primary application)
- `apps/desktop` — the Tauri desktop shell (`openframe-console`, published as the `openframe_console` cargo artifact)
- `apps/mobile` — the Capacitor Android/iOS shell

Follow this before [Quick Start](./quick-start.md) and [First Steps](./first-steps.md).

> **Note**
> This repository has no Docker Compose files and no CLI bootstrap scripts. Setup is driven by `npm` scripts and, for the native shells, platform build tools (Xcode, Android Studio/Gradle, Tauri/Cargo).

---

## Required Software And Versions

| Tool | Required Version | Why | Verify With |
|---|---|---|---|
| Node.js | `26` (pinned by `.nvmrc`) | Runs `apps/web`, `apps/mobile` scripts, and the desktop shell's web-bundle build | `node --version` |
| npm | `>=11.11.0` (enforced by `devEngines.packageManager` in each `package.json`) | Package management and all `npm run` scripts | `npm --version` |
| TypeScript | `5.9.3` (web), `^6.0.3` (mobile devDependency) | Type-checking across `apps/web` and `apps/mobile` | `npx tsc --version` |
| Rust toolchain | `>= 1.90` (pinned by `apps/desktop/src-tauri/Cargo.toml` `rust-version`) | Builds the Tauri desktop shell (`openframe-console`) | `rustc --version` |
| Cargo | matching the Rust toolchain | Builds the `app_lib` crate and its dependencies (`async-nats`, `tauri`, etc.) | `cargo --version` |
| Tauri CLI | `^2.1.0` (desktop devDependency) | `tauri dev` / `tauri build` commands used by `apps/desktop/package.json` | `npx tauri --version` |
| Android Gradle Plugin | `9.2.1` (pinned in `apps/mobile/android/build.gradle`) | Building the Android mobile shell | `./gradlew --version` (run from `apps/mobile/android`) |
| JDK (Android builds) | Android Studio's bundled JBR (used by the mobile build scripts, e.g. `apps/mobile/scripts/build-android-stage.sh`) | Required by Gradle for Android builds | `java -version` (with `JAVA_HOME` pointed at the JBR) |
| Xcode command-line tools | Required for iOS builds (`apps/mobile/scripts/build-ios-dev.sh`, `build-ios-stage.sh`, `build-ios-prod.sh`) | `xcodebuild` archive/export steps | `xcodebuild -version` |
| firebase-tools CLI | Latest (installed via `npm i -g firebase-tools`) | Distributing Android dev/stage builds through Firebase App Distribution | `firebase --version` |
| Docker (optional) | Any recent version supporting BuildKit | Building the `apps/web/Dockerfile` production image (`node:26.13.0-alpine3.24` base) | `docker --version` |

> **Note**
> Package installs across the monorepo use `npm ci`, not `npm install`, in CI and in the build scripts (for example `apps/desktop/scripts/build-web.sh` and `apps/desktop/Makefile`'s `deps` target). Prefer `npm ci` locally once a `package-lock.json` is present to match CI behavior.

### Per-App Dependency Highlights

The web app (`apps/web/package.json`) pins core framework and tooling versions you should be aware of:

| Package | Version | Role |
|---|---|---|
| `next` | `16.4.5` | Application framework |
| `react` / `react-dom` | `19.2.4` | UI runtime |
| `@flamingo-stack/openframe-frontend-core` | preview build `0.0.977` from `pkg.pr.new` (see [Ecosystem](../reference/architecture/ecosystem.md)) | Shared OpenFrame UI/domain library |
| `react-relay` / `relay-runtime` / `relay-compiler` | `20.1.1` | GraphQL data layer (requires `npm run relay` / `fetch-schema` during setup) |
| `graphql` | `16.12.0` | GraphQL schema types |
| `zustand` | `5.0.11` | Application state stores |
| `tailwindcss` | `3.4.19` | Styling |
| `vitest` | `5.0.5` | Unit test runner |
| `eslint` | `9.39.5` | Linting (flat config, multiple layers — see `apps/web/eslint.config.mjs`, `eslint.ci.mjs`, `eslint.types.mjs`, `eslint.cycles.mjs`) |

---

## System Requirements

| Resource | Minimum Guidance | Notes |
|---|---|---|
| Operating system | macOS, Linux, or Windows for web/desktop development; macOS required for iOS builds | iOS archiving (`xcodebuild archive`) only runs on macOS |
| CPU/RAM | A modern multi-core machine with at least 8 GB RAM | `npm run lint:types` in `apps/web` raises Node's heap via `NODE_OPTIONS=--max-old-space-size=8192`, indicating type-aware linting is memory-intensive |
| Disk space | Several GB free | `node_modules` across three apps (`apps/web`, `apps/mobile`, `apps/desktop`), plus Rust build artifacts (`target/`) and Android/iOS build outputs |
| Network access | Required to install npm/Cargo/Gradle/CocoaPods dependencies, and to fetch `@flamingo-stack/openframe-frontend-core` from `pkg.pr.new` | The library is installed as a pinned preview URL, not from the default npm registry |
| Mobile build machine | macOS with Xcode for iOS; any OS with Android Studio/JDK for Android | Android Studio's bundled JBR is referenced directly in the mobile build scripts (for example `JBR="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`) |

---

## Account And Access Requirements

OpenFrame does not use GitHub Issues or GitHub Discussions. Questions and community support happen on the OpenMSP Slack community: [openmsp.ai](https://www.openmsp.ai/) (invite: [join.slack.com/t/openmsp](https://join.slack.com/t/openmsp/shared_invite/zt-36bl7mx0h-3~U2nFH6nqHqoTPXMaHEHA)).

Depending on what you intend to build or ship, you will need:

- **GitHub access** to [flamingo-stack/openframe-oss-frontend](https://github.com/flamingo-stack/openframe-oss-frontend) for cloning, branching, and opening pull requests (see [`../development/contributing/guidelines.md`](../development/contributing/guidelines.md)).
- **Container registry access** if you need to pull or inspect published images — the CI workflows publish to `ghcr.io/flamingo-stack/openframe-oss-frontend/openframe-oss-frontend` (see `.github/workflows/release.yml` and `.github/workflows/test.yml`).
- **An OpenFrame backend / shared auth host** to authenticate against. The web app expects a tenant/shared host URL at runtime (see Environment Variables below); without one, authenticated features cannot be exercised locally.
- **Android signing credentials** (`ANDROID_UPLOAD_STORE_FILE`, `ANDROID_UPLOAD_STORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS`, `ANDROID_UPLOAD_KEY_PASSWORD`) only if producing a signed release build or Play Store bundle (`apps/mobile/scripts/build-android-prod.sh`, `apps/mobile/android/app/build.gradle`).
- **Firebase project access** (`firebase login`) only if distributing dev/stage Android builds through Firebase App Distribution (`apps/mobile/scripts/build-android-dev.sh`, `build-android-stage.sh`).
- **Apple Developer / App Store Connect access** only if archiving and exporting iOS builds (`apps/mobile/scripts/build-ios-dev.sh`, `build-ios-stage.sh`, `build-ios-prod.sh`).
- **google-services.json** per Android flavor (`prod`, `stage`, `dev`) supplied out-of-band if you need Firebase Cloud Messaging / push notifications to work locally; the Gradle build otherwise skips the Google Services plugin and logs that push notifications will not work.

> **Note**
> Never commit real credentials. Default logins, API keys, and signing secrets are not published in this repository — refer to your environment configuration for actual values.

---

## Environment Variables Needed

### Web App (`apps/web`)

The web app documents its environment variables in `apps/web/.env.example`. Copy it to a local `.env` (or equivalent) before running the app:

| Variable | Default / Example | Purpose |
|---|---|---|
| `NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER` | `false` | Enables the global DevTicket observer for SSO authentication |
| `NEXT_PUBLIC_AUTH_CHECK_INTERVAL` | `60000` | Milliseconds between authentication status checks |
| `NEXT_PUBLIC_APP_MODE` | `oss-tenant` | One of `oss-tenant`, `saas-tenant`, `saas-shared` |
| `NEXT_PUBLIC_GTM_CONTAINER_ID` | *(empty)* | Google Tag Manager container ID |
| `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` | *(empty)* | reCAPTCHA Enterprise site key; unset is fine for OSS/local dev |
| `NEXT_PUBLIC_BREW_CASK` | *(empty, defaults to `openframe-client`)* | Homebrew cask name shown in the Add Device Brew command |
| `NEXT_PUBLIC_SUPABASE_HOST` | *(empty)* | Supabase project host for direct image loading (otherwise images route through the proxy) |
| `NEXT_PUBLIC_FEATURE_SCRIPT_SCHEDULE` | `false` | Enables script scheduling functionality |
| `NEXT_PUBLIC_PR_NUMBER_ENABLED` | `false` | Shows a PR-number field on the signup form (dev environments only) |

Additional runtime-resolved values referenced by `apps/web/src/lib/runtime-config.ts` (surfaced through `next-runtime-env`, so they can also be injected at container runtime rather than build time):

| Variable (conceptual) | Accessor | Purpose |
|---|---|---|
| Tenant host URL | `runtimeEnv.tenantHostUrl()` | The service origin used for API and NATS WebSocket connections |
| Shared host URL | `runtimeEnv.sharedHostUrl()` | Shared authentication host |
| App scheme | `runtimeEnv.appScheme()` | Mobile OAuth callback scheme |
| App URL | `runtimeEnv.appUrl()` | Installation address used for SEO/asset path generation |

### Desktop Shell (`apps/desktop`)

| Variable | Required For | Notes |
|---|---|---|
| `OPENFRAME_SHARED_HOST_URL` | `make build` / `make build-staged` in `apps/desktop/Makefile` | Baked into the binary at compile time; discovery, `/oauth/login`, `/oauth/dev-exchange`, and `/oauth/refresh` all live there. The Makefile fails fast with an error if this is unset for a shippable build. |
| `OPENFRAME_POSTHOG_KEY` | Optional | PostHog project key for desktop analytics; unset means no analytics |
| `OPENFRAME_POSTHOG_HOST` | Optional | PostHog ingestion host |
| `OPENFRAME_VERSION` | Optional | Stamps the built app's reported version via `--config '{"version":"..."}'` |
| `TARGET` | Optional | Cross-compilation target passed to `tauri build --target` |
| `BUNDLES` | Optional | Restricts bundle output, e.g. `BUNDLES=app` for an unsigned `.app` |

### Mobile Shell (`apps/mobile`)

| Variable | Required For | Notes |
|---|---|---|
| `NEXT_PUBLIC_SHARED_HOST_URL` | All `build-android-*.sh` / `build-ios-*.sh` scripts | The environment-specific (dev/stage/prod) shared auth host; baked into both the web bundle and native `BuildConfig`/`Info.plist` |
| `NEXT_PUBLIC_APP_MODE` | Web bundle build step | Defaults to `saas-tenant` for mobile builds |
| `NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER` | Dev lane only | Defaults to `true` for the dev Android/iOS lanes |
| `NEXT_PUBLIC_MOBILE_APP_SCHEME` | Android prod, iOS lanes | Must match the Android intent-filter scheme (`@string/custom_url_scheme`) |
| `SKIP_WEB` | Optional | Reuses an already-staged `www/` bundle instead of rebuilding it |
| `WEB_ONLY` | Optional | Stages the web bundle and stops (useful for local device runs) |
| `SKIP_DISTRIBUTE` | Optional | Builds the APK without uploading to Firebase App Distribution |
| `RELEASE` | Optional | Builds a signed `*Release` Android variant instead of `*Debug` |
| `TESTER_GROUP` | Optional | Firebase App Distribution tester group (default `qa`) |
| `VERSION_CODE` / `VERSION_NAME` | Optional | Overrides Android `versionCode`/`versionName` or iOS build/marketing version |
| `ANDROID_UPLOAD_STORE_FILE` / `ANDROID_UPLOAD_STORE_PASSWORD` / `ANDROID_UPLOAD_KEY_ALIAS` / `ANDROID_UPLOAD_KEY_PASSWORD` | Signed Android release/prod builds | Required by `apps/mobile/android/app/build.gradle` to produce a signed APK/AAB; supplied via environment or Gradle properties, never committed |

### Docker Build (`apps/web/Dockerfile`)

| Build Argument | Purpose |
|---|---|
| `GITHUB_ACTOR` | Passed through during the CI image build |
| `OPENFRAME_BUNDLE_VERSION` | Reported by the bundle in the `X-OpenFrame-Client` header; CI supplies a release version or a `main-`/`pr-N-` plus short SHA form, capped at 32 characters |

---

## Verification Commands

Run these after installing prerequisites to confirm your environment is ready.

### Core Tooling

```bash
node --version
npm --version
npx tsc --version
```

Expect Node to resolve against the version in `.nvmrc` (`26`). If you use `nvm`, run `nvm use` from the repository root first.

### Web App Setup Check

```bash
cd apps/web
npm ci
npm run type-check
npm run lint
npm run test
```

- `type-check` runs `tsc --noEmit`.
- `lint` runs ESLint with `--max-warnings 0` against the flat config in `apps/web/eslint.config.mjs`.
- `test` runs `vitest run` followed by the Node-based tests in `npm run test:node`.

To confirm the local dev server starts:

```bash
cd apps/web
npm run dev
```

This runs `next dev -p ${PORT:-3000}`; visit `http://localhost:3000` once it is ready.

### Relay / GraphQL Schema Check

```bash
cd apps/web
npm run fetch-schema
npm run generate-enums
npm run relay
```

A successful `relay` run with no errors confirms your GraphQL schema and Relay compiler setup are consistent.

### Desktop Shell Check

```bash
cd apps/desktop
rustc --version
cargo --version
npx tauri --version
make lint
```

`make lint` runs `cargo fmt --all -- --check` and `cargo clippy --all-targets -- -D warnings` against `src-tauri`, after staging a placeholder web bundle via `make web-placeholder`.

To confirm a full unsigned local build works:

```bash
cd apps/desktop
npm run web:placeholder
OPENFRAME_SHARED_HOST_URL=https://your-shared-host npx tauri build --bundles app \
  --config '{"bundle":{"createUpdaterArtifacts":false}}'
```

### Mobile Shell Check

```bash
cd apps/mobile
npm ci
npm run test
```

`npm run test` runs the OTA fixture and stamp unit tests via Node's built-in test runner.

For Android, confirm Gradle and the JDK resolve correctly:

```bash
cd apps/mobile/android
./gradlew --version
```

For iOS, confirm Xcode command-line tools are present:

```bash
xcodebuild -version
```

### Docker Image Build Check (Optional)

```bash
cd apps/web
docker build -t openframe-oss-frontend .
```

This exercises the same multi-stage `Dockerfile` used by `.github/workflows/release.yml` and `.github/workflows/test.yml`, which publish to `ghcr.io/flamingo-stack/openframe-oss-frontend/openframe-oss-frontend`.

---

## Next Steps

Once these prerequisites are satisfied, continue to [Quick Start](./quick-start.md) to run the application locally, then [First Steps](./first-steps.md) for your first walkthrough. For a deeper look at how this repository's modules fit together, see the [Architecture Overview](../reference/architecture/README.md) and the [Ecosystem](../reference/architecture/ecosystem.md) page.
