#  Local Development

This guide covers cloning OpenFrame OSS Frontend, installing dependencies, running each app (web, desktop, mobile) locally, hot reload / watch workflows, and how to debug the code while it runs. For the full environment-variable reference see [Environment Configuration](./environment.md); for the broader module map see [Architecture Overview](../architecture/README.md).

> The repository is a monorepo: the Next.js web console lives in `apps/web`, the Tauri desktop shell in `apps/desktop`, and the Capacitor mobile shell in `apps/mobile`. Each app has its own `package.json` and its own dev loop; the web app is the primary surface for day-to-day feature work.

## Prerequisites

Before cloning, confirm you meet the baseline toolchain described in [Prerequisites](../../getting-started/prerequisites.md). At minimum you need:

- Node.js matching the major version pinned for this repository, with npm `>=11.11.0` (`devEngines.packageManager` in every `package.json` under `apps/*` enforces this and fails with `onFail: "error"` if your npm is older).
- Git.
- For the desktop shell: a Rust toolchain (`rust-version = "1.90"` in `apps/desktop/src-tauri/Cargo.toml`) and the Tauri CLI (installed as a dev dependency, `@tauri-apps/cli`).
- For the mobile shell: Android Studio / Xcode as applicable, plus the Capacitor CLI (`@capacitor/cli`), since `apps/mobile` wraps a Capacitor native shell.

## Clone And Setup

Clone the repository from its canonical location:

```bash
git clone https://github.com/flamingo-stack/openframe-oss-frontend.git
cd openframe-oss-frontend
```

### Install Web App Dependencies

The web console's manifest is at `apps/web/package.json`. Install its dependencies from that directory:

```bash
cd apps/web
npm ci
```

`npm ci` is recommended over `npm install` for a reproducible install against `package-lock.json`, matching what the Docker build does in `apps/web/Dockerfile` (`npm ci --no-audit --no-fund`).

The web app depends on `@flamingo-stack/openframe-frontend-core`, pinned in `apps/web/package.json` to a preview build:

```text
"@flamingo-stack/openframe-frontend-core": "https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977"
```

This package is published from the separate [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) repository. `npm ci` resolves it directly from that pinned preview URL, so no extra linking step is required for a normal checkout. If you are developing against a local checkout of that library instead, the web app exposes two convenience scripts that wrap `yalc`:

```bash
npm run core:link    # yalc add @flamingo-stack/openframe-frontend-core
npm run core:unlink  # yalc remove @flamingo-stack/openframe-frontend-core
```

### Copy Environment Variables

The web app ships an example environment file at `apps/web/.env.example`. Copy it before your first run:

```bash
cp .env.example .env.local
```

Key variables you are likely to touch during local development (full list in `apps/web/.env.example`):

| Variable | Purpose | Local default |
|---|---|---|
| `NEXT_PUBLIC_APP_MODE` | Selects `oss-tenant`, `saas-tenant`, or `saas-shared` behavior | `oss-tenant` |
| `NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER` | Enables automatic devTicket detection/exchange for SSO | `false` |
| `NEXT_PUBLIC_AUTH_CHECK_INTERVAL` | How often auth status is polled, in milliseconds | `60000` |
| `NEXT_PUBLIC_GTM_CONTAINER_ID` | Google Tag Manager container | unset |
| `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` | reCAPTCHA Enterprise site key for signup/reset flows | unset (fine for OSS/local) |
| `NEXT_PUBLIC_BREW_CASK` | Homebrew cask name shown in the Add Device command | unset (defaults to `openframe-client`) |
| `NEXT_PUBLIC_SUPABASE_HOST` | Hub project host for direct image loads | unset |
| `NEXT_PUBLIC_FEATURE_SCRIPT_SCHEDULE` | Enables script scheduling UI | `false` |
| `NEXT_PUBLIC_PR_NUMBER_ENABLED` | Shows a PR-number field on signup (dev only) | `false` |

See [Environment Configuration](./environment.md) for how these are consumed by `runtime-config.ts` and the rest of the application.

### Install Desktop Shell Dependencies (Optional)

The desktop shell (`apps/desktop`) only needs its own `npm ci` when you intend to run or build it:

```bash
cd apps/desktop
npm ci
```

### Install Mobile Shell Dependencies (Optional)

The mobile shell (`apps/mobile`) follows the same pattern:

```bash
cd apps/mobile
npm ci
```

## Running Locally

### Web Console

From `apps/web`, start the Next.js dev server:

```bash
npm run dev
```

This runs `next dev -p ${PORT:-3000}` (see the `dev` script in `apps/web/package.json`), so the app listens on port `3000` unless you export `PORT` to something else:

```bash
PORT=4000 npm run dev
```

Once running, open the printed local URL in your browser. The dev server picks up `.env.local` automatically through Next.js's standard environment loading, combined with the runtime-injected variables described in [Environment Configuration](./environment.md).

To run against a production-style build instead of the dev server:

```bash
npm run build
npm run start      # next start -p ${PORT:-3000}
```

A static export build (used by the desktop and mobile shells) is produced with:

```bash
npm run build:export   # OPENFRAME_BUILD_TARGET=export npm run build
```

A standalone Node server build/run cycle is also available:

```bash
npm run build
npm run start:standalone
```

`start:standalone` copies `public/` and the static assets into `dist/standalone`, then runs `scripts/server-entry.js` with `PORT` and `HOSTNAME=0.0.0.0`, mirroring the container entrypoint used in `apps/web/Dockerfile`.

### Desktop Shell

The desktop shell wraps the web app's **static export** inside a Tauri shell — it holds no UI code of its own. There are two ways to run it:

**Quick iteration with a placeholder bundle.** The `predev` hook in `apps/desktop/package.json` automatically stages a minimal placeholder `www/index.html` (via `apps/desktop/scripts/make-placeholder-web.mjs`) if nothing has been built yet, so the shell can compile and run without waiting on a full web export:

```bash
cd apps/desktop
npm run dev   # predev stages a placeholder bundle, then runs: tauri dev --no-dev-server
```

This is useful for shell-only work (native menus, auto-update, notifications, NATS plumbing) where the embedded web content does not matter yet.

**Running with the real web bundle.** To exercise the actual OpenFrame UI inside the desktop shell, build the web export first and then start the shell:

```bash
cd apps/desktop
npm run build:web   # bash scripts/build-web.sh — builds apps/web as a static export into apps/desktop/www
npm run dev
```

`scripts/build-web.sh` installs `apps/web` dependencies if `node_modules` is missing, then runs `apps/web`'s `build` script with `OPENFRAME_BUILD_TARGET=export` and `NEXT_PUBLIC_APP_MODE=saas-tenant`, and stages the resulting `dist/` into `apps/desktop/www`.

A full unsigned local `.app` build (skipping updater artifact signing) looks like:

```bash
npm run web
OPENFRAME_SHARED_HOST_URL=<host> npx tauri build --bundles app \
  --config '{"bundle":{"createUpdaterArtifacts":false}}'
```

`apps/desktop/Makefile` documents equivalent `make` targets (`make deps`, `make web`, `make web-placeholder`, `make build`, `make build-staged`) if you prefer Make over the npm scripts directly; note that `make build` and `make build-staged` require `OPENFRAME_SHARED_HOST_URL` to be set, since the shared auth host is baked into the Rust binary at compile time.

### Mobile Shell

The mobile shell is a Capacitor wrapper, also holding no UI code of its own — see `apps/mobile/package.json`'s description: "wraps the openframe-frontend static export. No UI code lives here."

Stage a placeholder bundle for quick native-shell iteration:

```bash
cd apps/mobile
npm run web:placeholder   # node scripts/make-placeholder-web.mjs
```

Build the real web export and sync it into the native project:

```bash
npm run build:web   # bash scripts/build-web.sh
npm run sync        # cap sync
```

Then open the native IDE for the platform you are targeting:

```bash
npm run open:ios     # cap open ios
npm run run:ios      # cap run ios
```

For Android, the environment-specific shell scripts under `apps/mobile/scripts/` (for example `build-android-stage.sh`, `build-android-dev.sh`, `build-android-prod.sh`) wrap the Gradle build for each flavor (`dev`, `stage`, `prod`), each requiring `NEXT_PUBLIC_SHARED_HOST_URL` to be exported for that environment's shared auth host. Passing `WEB_ONLY=1` to any of these stages only the web bundle plus `cap sync`, which is the fastest loop for local native testing:

```bash
NEXT_PUBLIC_SHARED_HOST_URL=https://openframe.build WEB_ONLY=1 scripts/build-android-dev.sh
```

`apps/mobile/scripts/inject-env.mjs` is the mobile equivalent of the desktop's runtime env injection; consult `apps/mobile/package.json`'s `inject-env` script when environment values need to be baked into a mobile build rather than injected at runtime.

## Hot Reload / Watch Mode

### Web App

`npm run dev` (Next.js dev server) provides hot reload out of the box — edits to files under `apps/web/src` trigger fast refresh in the browser without a full reload for most component changes.

Two additional watch modes exist for specific workflows:

- **Relay watch mode.** If you are changing GraphQL fragments or queries, run the Relay compiler in watch mode alongside `npm run dev` so generated artifacts stay in sync:

  ```bash
  npm run relay:watch   # relay-compiler --watch
  ```

  A one-shot compile is available as `npm run relay` (`relay-compiler`), and `apps/web/scripts/fetch-schema.mjs` (invoked via `npm run fetch-schema`) refreshes the local GraphQL schema when the backend schema changes.

- **Test watch mode.** For unit tests, Vitest's watch mode re-runs affected tests on save:

  ```bash
  npm run test:watch   # vitest
  ```

  A single non-watch run of the full suite (Vitest plus the Node-based tests in `src/lib/*.test.mjs`) is `npm run test` (`vitest run && npm run test:node`).

### Desktop Shell

`npm run dev` in `apps/desktop` runs `tauri dev --no-dev-server`, which rebuilds and relaunches the native Rust shell when `src-tauri` sources change, while the embedded `www/` bundle is static for that session (rebuild it with `npm run build:web` to pick up web changes, or run the web app's own dev server separately and point your testing at the browser for UI iteration).

### Mobile Shell

The mobile shell has no live-reload dev server configured in `capacitor.config.ts` by design — the build scripts (`build-android-dev.sh`, `build-ios-dev.sh`, etc.) explicitly check for and reject a live-reload `server.url` before producing a shippable build, since that would point a packaged app at a developer's machine. For UI iteration, prefer running the web app directly in a browser or through the desktop shell, and reserve native builds for testing the Capacitor bridge, push notifications, and OTA behavior.

## Debug Configuration

### Browser DevTools (Web App)

With `npm run dev` running, use your browser's DevTools as the primary debugging surface:

- React component state and hooks can be inspected with the React DevTools browser extension.
- Network requests through the shared API client (`apps/web/src/lib/api-client.ts`) and Relay/GraphQL traffic are visible in the Network tab; look for calls to `/api/graphql` and `/api/me`.
- `apps/web/src/app` route groups mirror the URL structure, so a breakpoint in a page or hook file under `apps/web/src/app/(app)/<feature>` maps directly to what is rendered.

### VS Code

The repository ships editor defaults at `.vscode/settings.json` and `.vscode/extensions.json` that are directly relevant to a debugging session:

- `typescript.tsdk` is pointed at `apps/web/node_modules/typescript/lib`, so TypeScript-aware navigation and inline errors use the project's pinned compiler version rather than any globally installed one.
- `eslint.workingDirectories` is set to `apps/web` with `changeProcessCWD: true`, since the web app's ESLint config and `node_modules` live there, not at the workspace root.
- `editor.codeActionsOnSave` runs `source.fixAll.eslint` on save; `editor.formatOnSave` uses Prettier (`esbenp.prettier-vscode`) as the default formatter for TypeScript, JavaScript, JSON, and CSS.
- Recommended extensions (`.vscode/extensions.json`) are Prettier and ESLint; Biome is explicitly listed as unwanted and disabled (`"biome.enabled": false` in settings), since the project no longer uses it.

When attaching a debugger to Next.js itself (for server-side code paths, API routes, or SSR issues), use Node's standard inspector flag with the dev script, for example by running `node --inspect` wrapped around the Next CLI, or your editor's built-in "Attach to Node" / "Launch via npm" debug configuration pointed at the `dev` script in `apps/web/package.json`.

### Type Checking

Run the TypeScript compiler without emitting output to catch type errors before they surface at runtime:

```bash
cd apps/web
npm run type-check   # tsc --noEmit
```

For the stricter, type-aware ESLint pass (heavier, intended for pre-push validation rather than every save):

```bash
npm run lint:types   # NODE_OPTIONS=--max-old-space-size=8192 eslint . --config eslint.types.mjs --no-cache --max-warnings 0
```

### Linting

Day-to-day linting during development:

```bash
npm run lint         # eslint . --cache --max-warnings 0
npm run lint:fix      # eslint . --cache --fix
```

Additional targeted checks exist for import cycles and CI-equivalent linting:

```bash
npm run lint:cycles   # eslint . --config eslint.cycles.mjs --no-cache --max-warnings 0
npm run lint:ci       # eslint . --no-cache --config eslint.ci.mjs --max-warnings 0
```

> When working on icons in `apps/web/src/**/*.tsx`, note the active review rule requiring icons to come from `@flamingo-stack/openframe-frontend-core/components/icons-v2` (or `…/components/icons` for the legacy set) rather than inline SVG or locally redrawn components — inline SVG is reserved for one-off brand assets and must use ODS colors (`currentColor` or `text-ods-*` classes), never a hardcoded hex fill.

### Desktop Shell (Rust)

For the Tauri shell, standard Rust tooling applies from `apps/desktop`:

```bash
cd apps/desktop
make fmt-check   # cargo fmt --all -- --check
make clippy      # cargo clippy --all-targets -- -D warnings (runs against a placeholder web bundle)
make lint        # fmt-check + clippy
make test        # cargo test (also against a placeholder web bundle)
```

Rust panics and logs from the Tauri process surface in the terminal where `npm run dev` (or `make build-staged`) is running; `tauri-plugin-log` is configured as a dependency in `apps/desktop/src-tauri/Cargo.toml` for structured logging inside the shell.

### Mobile Shell (Node Test Scripts)

The mobile shell's own test suite covers its OTA (over-the-air update) logic in plain Node, useful when debugging update/rollback behavior without a device:

```bash
cd apps/mobile
npm run test   # node --test scripts/ota.test.mjs scripts/ota-fixtures.test.mjs scripts/ota-stamp.test.mjs
```

Android-side debugging (native plugins, token lifecycle, OTA bundle handling) uses standard Android Studio tooling against the JVM and instrumented tests under `apps/mobile/android/app/src/test` and `apps/mobile/android/app/src/androidTest`, invoked through Gradle (`./gradlew`) rather than an npm script.

## Where To Go Next

Once your local environment is running, [Environment Configuration](./environment.md) covers the full set of runtime variables in more depth, and [Architecture Overview](../architecture/README.md) explains how the web app's feature modules, GraphQL layer, and shared `@flamingo-stack/openframe-frontend-core` package fit together. For contribution conventions once you are ready to open a change, see [Contributing Guidelines](../contributing/guidelines.md).
