
# Local Development

This guide covers cloning OpenFrame OSS Frontend, installing dependencies, running each app locally, enabling hot reload, and configuring debugging for the web, desktop, and mobile surfaces of this monorepo.

> This repository is a **monorepo app** that publishes the `openframe_console` cargo artifact (the Tauri desktop shell) and depends on `@flamingo-stack/openframe-frontend-core` (npm, from OpenFrame OSS Library) and `openframe_common` / `async_nats` (cargo, from OpenFrame OSS Library and NATS Rust Client). See [Ecosystem](../../reference/architecture/ecosystem.md) for the full dependency graph.

## Repository Layout

The workspace contains three application targets plus the shared tooling that operates across them:

| Path | App | Stack |
|---|---|---|
| `apps/web` | OpenFrame Frontend (the main web app) | Next.js 16, React 19, Relay, TypeScript |
| `apps/desktop` | OpenFrame Console (Tauri desktop shell) | Rust, Tauri 2, embeds the web app's static export |
| `apps/mobile` | OpenFrame Mobile (Capacitor shell) | Capacitor 8, Android/iOS, embeds the web app's static export |

The desktop and mobile shells do not contain their own UI code. They each stage a static export of `apps/web` into a local `www/` directory and embed it. This means most day-to-day frontend development happens inside `apps/web`, while the desktop and mobile `package.json` files exist mainly to build, stage, and package that export.

## Prerequisites

Before cloning, confirm your toolchain matches what the repository expects:

- **Node.js** — the root `devEngines.packageManager` constraint across `apps/web`, `apps/desktop`, and `apps/mobile` requires `npm >= 11.11.0`. The `apps/web/Dockerfile` pins Node to `node:26.13.0-alpine3.24`, so match that major version locally where possible.
- **Rust** — required only for desktop development. `apps/desktop/src-tauri/Cargo.toml` declares `rust-version = "1.90"`.
- **Tauri CLI** — installed as a dev dependency of `apps/desktop` (`@tauri-apps/cli`); no separate global install is required for `npm run dev` inside that workspace.
- **Android Studio / Xcode** — required only if you intend to run the mobile shell; the mobile build scripts (for example `apps/mobile/scripts/build-android-stage.sh`) assume a local Android Studio JBR path and a configured Xcode project.

For a full environment variable reference, see [Environment Configuration](./environment.md). For the very first steps after cloning, see [Quick Start](../../getting-started/quick-start.md) and [Prerequisites](../../getting-started/prerequisites.md).

## Clone And Setup

Clone the repository from its canonical location:

```bash
git clone https://github.com/flamingo-stack/openframe-oss-frontend.git
cd openframe-oss-frontend
```

### Install Web App Dependencies

Most local development happens in `apps/web`. Install its dependencies directly in that workspace:

```bash
cd apps/web
npm ci
```

`npm ci` is preferred over `npm install` for a clean, lockfile-accurate install, and matches what `apps/web/Dockerfile` runs during the container build.

### Copy Environment Variables

`apps/web/.env.example` documents every public environment variable the frontend reads, including `NEXT_PUBLIC_APP_MODE`, `NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER`, `NEXT_PUBLIC_AUTH_CHECK_INTERVAL`, `NEXT_PUBLIC_RECAPTCHA_SITE_KEY`, `NEXT_PUBLIC_BREW_CASK`, `NEXT_PUBLIC_SUPABASE_HOST`, and feature flags such as `NEXT_PUBLIC_FEATURE_SCRIPT_SCHEDULE` and `NEXT_PUBLIC_PR_NUMBER_ENABLED`. Copy it to a local `.env` file before running the app:

```bash
cp .env.example .env
```

For OSS tenant development, `NEXT_PUBLIC_APP_MODE` should be set to `oss-tenant`, which is also its documented default. Full details on each variable live in [Environment Configuration](./environment.md).

### Install Desktop Or Mobile Dependencies (Optional)

Only needed if you're working on the Tauri shell or the Capacitor shell:

```bash
cd apps/desktop
npm ci
```

```bash
cd apps/mobile
npm ci
```

Both `package.json` files declare the same `npm >= 11.11.0` engine constraint as the web app.

## Running Locally

### Web App

From `apps/web`, start the Next.js dev server:

```bash
npm run dev
```

The `dev` script runs `next dev -p ${PORT:-3000}`, so the app listens on port 3000 by default; override it by exporting `PORT` before running the command.

Other relevant scripts defined in `apps/web/package.json`:

| Script | Command | Purpose |
|---|---|---|
| `npm run build` | `generate-enums` then `relay-compiler` then `next-styles build` | Production build, including GraphQL schema enum generation and Relay compilation |
| `npm run build:export` | `OPENFRAME_BUILD_TARGET=export npm run build` | Static export build, the same kind of output the desktop and mobile shells embed |
| `npm run build:local` | `next-styles build -- --webpack` | Local build variant using webpack instead of the default bundler |
| `npm start` | `next start -p ${PORT:-3000}` | Runs a production build locally |
| `npm run start:standalone` | copies `public` and `dist/static` into `dist/standalone`, then runs `server-entry.js` | Runs the standalone server output, the same shape produced by the Docker image |

### Fetching The GraphQL Schema

If your local schema is out of date, `apps/web/package.json` exposes:

```bash
npm run fetch-schema
```

This runs `scripts/fetch-schema.mjs`. Relay and the generated schema enums (`npm run generate-enums`, backed by `scripts/generate-schema-enums.mjs`) depend on having an up-to-date schema file, so run this before `npm run build` or `npm run relay` if you've changed backend GraphQL types.

### Desktop App (Tauri)

From `apps/desktop`:

```bash
npm run dev
```

This runs `predev` first (`node scripts/make-placeholder-web.mjs --if-missing`), which stages a minimal placeholder `www/index.html` bundle *only if one is not already present* — this exists because Tauri's `generate_context!` macro embeds the `www/` directory at compile time, so it must exist even before you've built the real web export. The `dev` script itself runs `tauri dev --no-dev-server`.

To stage the **real** web app export instead of the placeholder:

```bash
npm run build:web
```

This runs `apps/desktop/scripts/build-web.sh`, which builds `apps/web` with `OPENFRAME_BUILD_TARGET=export` and `NEXT_PUBLIC_APP_MODE=saas-tenant`, then copies `apps/web/dist` into `apps/desktop/www`. Run `npm run dev` again afterward to pick up the real bundle.

For a full unsigned local `.app` build (skipping updater artifact signing), `apps/desktop/Makefile` documents:

```bash
make web
OPENFRAME_SHARED_HOST_URL=<host> npx tauri build --bundles app \
  --config '{"bundle":{"createUpdaterArtifacts":false}}'
```

The Makefile also exposes `make lint` (`fmt-check` plus `clippy`), `make test` (`cargo test` after staging a placeholder bundle), and `make clean`.

> `OPENFRAME_SHARED_HOST_URL` is required for any shippable desktop build — it is the one auth host baked into the binary at compile time (`apps/desktop/src-tauri/src/lib.rs`). A plain local `npm run dev` does not require it.

### Mobile App (Capacitor)

Mobile development happens per-platform through native tooling rather than a single `npm run dev`. `apps/mobile/package.json` exposes:

| Script | Purpose |
|---|---|
| `npm run build:web` | Runs `scripts/build-web.sh` to stage the web export |
| `npm run inject-env` | Runs `scripts/inject-env.mjs` to bake environment values into the staged bundle |
| `npm run sync` | Runs `cap sync` |
| `npm run open:ios` | Runs `cap open ios` |
| `npm run run:ios` | Runs `cap run ios` |

For Android, the stage and dev build scripts in `apps/mobile/scripts/` (for example `build-android-stage.sh` and the dev equivalent) build the web bundle, assemble an APK via Gradle, and can push to Firebase App Distribution. These scripts require `NEXT_PUBLIC_SHARED_HOST_URL` to be set to the appropriate environment's shared auth host — see the comments at the top of `apps/mobile/scripts/build-android-stage.sh` and `apps/mobile/scripts/build-android-dev.sh` for the full list of required and optional variables (`SKIP_WEB`, `WEB_ONLY`, `SKIP_DISTRIBUTE`, `RELEASE`, `TESTER_GROUP`, `VERSION_CODE`, `VERSION_NAME`).

For a **local, non-distributed** run, pass `WEB_ONLY=1` to stage the web bundle and run `cap sync` without building or distributing a binary, then open the project in Android Studio or Xcode directly.

The Android Gradle wrapper lives at `apps/mobile/android/gradlew`; Gradle tasks such as `assembleDevDebug` are invoked by the build scripts rather than run ad hoc.

## Linting, Formatting, And Type Checking

`apps/web/package.json` centralizes code-quality tooling around `oxlint` and `prettier`:

```bash
npm run lint          # oxlint .
npm run lint:fix       # oxlint . --fix
npm run lint:types     # oxlint . --config oxlint.types.mts
npm run lint:cycles    # node scripts/check-import-cycles.mjs
npm run lint:ci        # lint:cycles, then oxlint . --config oxlint.ci.mts
npm run format         # prettier --check .
npm run format:fix     # prettier --write .
npm run type-check     # tsc --noEmit
```

Custom lint rules live in `apps/web/lint-rules/` (for example `component-shape.mjs`, `conventions.mjs`, `form-label-scale.mjs`, `no-graphql-folder.mjs`, `react-hook-form-needs-no-memo.mjs`, `relay-visit-key.mjs`). VS Code users get these wired up automatically: `.vscode/settings.json` points `oxc.path.oxlint` at `apps/web/node_modules/.bin/oxlint` and sets Prettier as the default formatter for TypeScript, JavaScript, JSON, and CSS, with `editor.codeActionsOnSave` applying `source.fixAll.oxc`. The recommended extensions are listed in `.vscode/extensions.json` (`esbenp.prettier-vscode`, `oxc.oxc-vscode`), with Biome and ESLint explicitly disabled in settings since the project has moved off them.

Additional page-quality checks specific to this codebase:

```bash
npm run check:loading           # scripts/check-page-skeletons.mjs
npm run check:loading-geometry  # scripts/check-loading-geometry.mjs
npm run css:budget:check        # next-styles budget --budget 37000
```

## Running Tests

From `apps/web`:

```bash
npm test            # vitest run, then test:node
npm run test:watch  # vitest (watch mode)
npm run test:node   # node --test src/lib/*.test.mjs lint-rules/*.test.mjs
```

Desktop Rust tests:

```bash
cd apps/desktop
make test
```

`make test` runs `web-placeholder` first so the crate can compile without a real web export, then runs `cargo test` inside `src-tauri`.

Mobile tests (OTA update logic):

```bash
cd apps/mobile
npm test
```

This runs `node --test` against `scripts/ota.test.mjs`, `scripts/ota-fixtures.test.mjs`, and `scripts/ota-stamp.test.mjs`.

For broader testing conventions and CI expectations, see [Testing](../testing/README.md).

## Hot Reload / Watch Mode

### Web App

`next dev` (invoked by `npm run dev` in `apps/web`) provides Next.js's built-in Fast Refresh: edits to React components, routes, and most TypeScript modules under `apps/web/src` are reflected in the browser without a full reload, and component state is generally preserved across edits.

### Relay Watch Mode

Because this app uses Relay, GraphQL operations and fragments need their artifacts regenerated when you change a `graphql` tag. Run the compiler in watch mode alongside `npm run dev`:

```bash
npm run relay:watch
```

This runs `relay-compiler --watch`, continuously regenerating artifacts as you edit `.graphql`-tagged code. A one-off compile is available via:

```bash
npm run relay
```

### Desktop Shell

The desktop shell itself has no independent watch mode for UI code, since it embeds a static export rather than running a dev server against live React components. The practical hot-reload loop when working on desktop-specific behavior is:

1. Run `apps/web`'s own `npm run dev` for UI iteration.
2. Re-run `npm run build:web` in `apps/desktop` (which calls `apps/web`'s `build:export`) to refresh the staged `www/` bundle when you need to see it inside the actual Tauri shell.
3. Restart `npm run dev` in `apps/desktop` to pick up the refreshed bundle.

Rust-side changes under `apps/desktop/src-tauri` are recompiled by `tauri dev` automatically on the next run; `tauri dev --no-dev-server` does not start a separate frontend dev server because the web export is already a static bundle.

### Mobile Shell

Similarly, mobile has no bundled Next.js dev server. Iterate on UI in `apps/web`, then re-stage with `npm run build:web` (or the platform-specific build script with `WEB_ONLY=1`) and re-sync with `npm run sync` before testing in Android Studio or Xcode. Note the explicit guard in the Android and iOS build scripts that **rejects** a committed `capacitor.config.ts` containing a live-reload `server.url` — live reload against a dev server is not a supported shipping configuration for this shell.

## Debug Configuration

### Web App (Browser Devtools)

Because `apps/web` runs as a standard Next.js app in development, use your browser's devtools and React devtools extension against `http://localhost:3000` (or your configured `PORT`). Source maps are provided by the Next.js dev server by default.

For TypeScript-level checking without running the dev server:

```bash
npm run type-check
```

### Desktop Shell (Rust + WebView)

Desktop debugging has two layers:

- **WebView content** — since the shell embeds the web export, inspect the embedded page with your OS's native WebView devtools (for example, right-click → Inspect Element on platforms that expose it through Tauri's webview).
- **Rust side** — `apps/desktop/src-tauri` uses the `tauri-plugin-log` and `tracing` crates (see `Cargo.toml`); `tracing` is explicitly configured to forward `async-nats` tracing events to the log plugin, so NATS-related connectivity issues surface through the same logging path as the rest of the shell. Use `make lint` (`cargo fmt --check` plus `cargo clippy --all-targets -- -D warnings`) before debugging deeper issues, since warnings are denied in CI-equivalent checks.

Desktop-specific debug-relevant source files include `apps/desktop/src-tauri/src/lib.rs` (env injection and the shared host setup), `apps/desktop/src-tauri/src/nats.rs` (NATS notification plane), `apps/desktop/src-tauri/src/notifications.rs` / `notification_actions.rs`, `apps/desktop/src-tauri/src/tokens.rs`, and platform-specific files such as `macos_wake.rs`, `windows_toast.rs`, and `windows_activator.rs`.

### Mobile Shell (Native Debuggers)

- **Android** — debug through Android Studio against the `dev`, `stage`, or `prod` flavor/variant (for example `devDebug`). Native Java sources relevant to debugging live under `apps/mobile/android/app/src/main/java/ai/openframe/mobile/`, including `TokenLifecycle.java`, `NativeAuthPlugin.java`, `UpdateChecker.java`, and the `ota/` package (`BundleReader.java`, `OtaSession.java`, `OtaState.java`, and related classes) that implements over-the-air bundle updates. Corresponding JVM tests live under `apps/mobile/android/app/src/test/java/ai/openframe/mobile/`.
- **iOS** — debug through Xcode using the appropriate scheme (for example `App Dev` for the dev lane, per `apps/mobile/scripts/build-ios-dev.sh`).
- **OTA / update logic** — since update behavior is pure Node/Java logic shared between test harnesses, the fastest debug loop for that layer is the Node test suite (`npm test` in `apps/mobile`) rather than a full device build.

### Environment-Driven Debug Behavior

Several environment variables change runtime behavior relevant to debugging auth and SSO flows:

- `NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER` (documented in `apps/web/.env.example`) toggles the global DevTicket observer used for SSO authentication; the dev Android and iOS build lanes (`build-android-dev.sh`, `build-ios-dev.sh`) default this to `true` specifically to aid debugging SSO exchange issues in that lane.
- `NEXT_PUBLIC_AUTH_CHECK_INTERVAL` controls how often auth status is polled (default `60000` ms per `.env.example`); lowering it can help observe auth-state transitions more quickly while debugging.

## Where To Go Next

- [Environment Configuration](./environment.md) for the complete list of environment variables across all three apps.
- [Architecture Overview](../architecture/README.md) for how the web, desktop, and mobile apps relate to each other and to the OpenFrame OSS Library.
- [Security](../security/README.md) and [Testing](../testing/README.md) for the policies enforced around this codebase.
- [Contributing Guidelines](../contributing/guidelines.md) before opening a pull request.
- [Quick Start](../../getting-started/quick-start.md) and [First Steps](../../getting-started/first-steps.md) if you are setting up the project for the very first time.
