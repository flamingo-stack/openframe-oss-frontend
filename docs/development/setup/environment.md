
# Development Environment Setup

This guide covers the local tools, editor configuration, and environment variables needed to work on **OpenFrame OSS Frontend** ([flamingo-stack/openframe-oss-frontend](https://github.com/flamingo-stack/openframe-oss-frontend)). It does not cover cloning or running the app end-to-end — see [Local Development](./local-development.md) for that workflow. This document focuses on what to install and configure before you open the project.

> The repository is a multi-app workspace: the Next.js web app at `apps/web`, the Tauri desktop shell at `apps/desktop`, and the Capacitor mobile shell at `apps/mobile`. Most day-to-day frontend work happens in `apps/web`.

## Required Development Tools

### Node.js

The repository pins the Node.js version in [`.nvmrc`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/.nvmrc):

```text
26
```

If you use [nvm](https://github.com/nvm-sh/nvm), install and select the pinned version from the repository root:

```bash
nvm install
nvm use
```

### npm

Both `apps/desktop/package.json` and `apps/mobile/package.json` declare a `devEngines.packageManager` constraint requiring npm `>=11.11.0`, with `"onFail": "error"`. Check your npm version and upgrade if needed:

```bash
npm --version
npm install -g npm@latest
```

### Workspace-Level Tooling (apps/web)

The web app (`apps/web/package.json`, published as `openframe-frontend`) relies on a specific toolchain, pinned in `devDependencies`:

| Tool | Version | Purpose |
|---|---|---|
| `typescript` | 5.9.3 | Type checking (`npm run type-check`) |
| `oxlint` | 1.100.0 | Linting (`npm run lint`, `npm run lint:fix`) |
| `oxlint-tsgolint` | 7.1.2000 | Type-aware lint rules |
| `prettier` | 3.9.6 | Formatting (`npm run format`, `npm run format:fix`) |
| `vitest` | 5.0.5 | Unit tests (`npm run test`, `npm run test:watch`) |
| `relay-compiler` | 20.1.1 | Generates Relay artifacts for GraphQL (`npm run relay`, `npm run relay:watch`) |
| `husky` | 9.1.7 | Git hooks (pre-commit lint/format/type-check gate) |
| `tailwindcss` | 3.4.19 | Styling |
| `babel-plugin-react-compiler` | 1.0.0 | React Compiler support |

Install dependencies from `apps/web`:

```bash
cd apps/web
npm install
```

`husky` is wired through the web app's `prepare` script, which runs `cd ../.. && husky || true` — it installs the repository-root `.husky/pre-commit` hook as part of `npm install`.

### Rust Toolchain (Desktop Shell)

The desktop console (`apps/desktop/src-tauri/Cargo.toml`, package `openframe-console`) requires:

- **Rust:** `rust-version = "1.90"` (needed for `tauri-plugin-updater` 2.14 and `io::ErrorKind::{QuotaExceeded, CrossesDevices}`).
- The Tauri CLI, declared as a devDependency in `apps/desktop/package.json`: `@tauri-apps/cli ^2.1.0`.

Install Rust via [rustup](https://rustup.rs/) if you plan to build or run the desktop shell, then install the desktop app's npm dependencies:

```bash
cd apps/desktop
npm install
```

Desktop-specific scripts available from `apps/desktop/package.json`:

```bash
npm run web:placeholder   # generate a placeholder web bundle (scripts/make-placeholder-web.mjs)
npm run build:web         # build the real web bundle (scripts/build-web.sh)
npm run dev                # tauri dev --no-dev-server
npm run build              # tauri build
```

### Mobile Shell Tooling

The mobile shell (`apps/mobile/package.json`, `openframe-mobile`) wraps the web app's static export using Capacitor. It requires:

- Xcode (for iOS) and/or Android Studio with the Android SDK, for native builds.
- Java, for the native Android modules under `apps/mobile/android/app/src/main/java`.
- The Capacitor CLI, declared as a devDependency: `@capacitor/cli ^8.4.3`.

Install from `apps/mobile`:

```bash
cd apps/mobile
npm install
```

Useful scripts from `apps/mobile/package.json`:

```bash
npm run web:placeholder   # placeholder web bundle for local iteration
npm run build:web          # real static export (scripts/build-web.sh)
npm run inject-env         # inject window.__ENV into www/index.html (scripts/inject-env.mjs)
npm run sync                # cap sync
npm run open:ios            # cap open ios
```

`apps/mobile/.editorconfig` documents the formatting already used across the mobile shell's files: two-space indentation for TypeScript/JSON/YAML, four-space indentation for Java/Kotlin/Swift, LF line endings, and trimmed trailing whitespace (except in Markdown).

### Git Hooks

The repository-root [`.husky/pre-commit`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/.husky/pre-commit) hook runs automatically once `apps/web`'s `npm install` has executed its `prepare` script. On every commit touching `apps/web`, it:

1. Changes into `apps/web` (git hooks run from the repository root; the JS/TS tooling lives in `apps/web`).
2. Collects staged `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs` files.
3. Refuses to proceed if a staged file also has unstaged edits, to avoid checking content that will not actually be committed.
4. Runs `npx oxlint --config oxlint.ci.mts --no-error-on-unmatched-pattern` against the staged files.
5. Runs `npx prettier --check --ignore-unknown` against the staged files.
6. Runs `npx tsc --noEmit --pretty false` and filters the output to only the staged files' diagnostics.

There is no JS/TS gate for `apps/desktop` or `apps/mobile` in this hook.

## IDE Recommendations And Setup

### Visual Studio Code

VS Code is the recommended editor; the repository ships workspace configuration for it.

#### Recommended Extensions

[`.vscode/extensions.json`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/.vscode/extensions.json) declares the recommended and unwanted extensions:

```json
{
  "recommendations": ["esbenp.prettier-vscode", "oxc.oxc-vscode"],
  "unwantedRecommendations": ["biomejs.biome"]
}
```

| Extension | Role |
|---|---|
| `esbenp.prettier-vscode` | Formats on save using `apps/web/prettier.config.mjs` |
| `oxc.oxc-vscode` | Runs Oxlint against `apps/web/oxlint.config.mts` and applies autofixes on save |
| `biomejs.biome` (unwanted) | Biome was the prior formatter/linter; it is retired (gone as of 2026-09-01 / 2026-12-31 per the settings comments below) and must not run against this workspace |

VS Code will prompt you to install the recommended extensions and warn you to uninstall Biome if you have it enabled globally.

#### Workspace Settings

[`.vscode/settings.json`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/.vscode/settings.json) configures the editor to match the project's tooling:

- **TypeScript SDK:** pinned to `apps/web/node_modules/typescript/lib` (`typescript.tsdk`), with `typescript.enablePromptUseWorkspaceTsdk` enabled so VS Code uses the workspace's TypeScript version rather than its bundled one.
- **Format on save:** `editor.formatOnSave: true`, with `editor.defaultFormatter` set to `esbenp.prettier-vscode`.
- **Lint autofix on save:** `editor.codeActionsOnSave` sets `"source.fixAll.oxc": "explicit"` (object form, not the deprecated array form). This also sorts imports on save via the `perfectionist/sort-imports` rule, so no separate `source.organizeImports` action is configured — adding one would conflict with the Oxlint import-ordering rule.
- **Oxlint binary path:** `oxc.path.oxlint` points at `apps/web/node_modules/.bin/oxlint`, because `node_modules` lives under `apps/web`, not the workspace root. `oxc.configPath` is intentionally left unset so the extension discovers `apps/web/oxlint.config.mts` next to the files it lints.
- **ESLint disabled:** `eslint.enable: false`, since ESLint configs no longer exist in this workspace.
- **Biome disabled:** `biome.enabled: false`, to stop a globally installed Biome extension from formatting against a removed config.
- **Per-language formatters:** TypeScript, TSX, JavaScript, JSX, JSON, JSONC, and CSS are all explicitly routed to the Prettier extension.
- **Search exclusions:** `**/dist` and `**/.next` are excluded from workspace search.

> The rules that need full type information (for example `npm run lint:types`) are not covered by the editor's live lint pass — they still carry a backlog and run separately via `apps/web/oxlint.types.mts`.

### Editor-Agnostic Formatting (EditorConfig)

[`apps/mobile/.editorconfig`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/mobile/.editorconfig) documents the indentation conventions already used in the mobile shell's files, for editors that honor [EditorConfig](https://editorconfig.org/):

```text
root = true

[*]
charset = utf-8
end_of_line = lf
insert_final_newline = true
trim_trailing_whitespace = true

[*.{ts,tsx,js,mjs,cjs,json,yml,yaml}]
indent_style = space
indent_size = 2

[*.{java,kt,swift}]
indent_style = space
indent_size = 4

[*.md]
trim_trailing_whitespace = false
```

If your editor supports EditorConfig, install its plugin (most JetBrains IDEs and several VS Code extensions support it natively) so indentation stays consistent across TypeScript, Java, Kotlin, and Swift files without manual configuration.

## TypeScript Configuration

[`apps/web/tsconfig.json`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/tsconfig.json) is the source of truth for compiler behavior in the web app:

- `strict: true` — strict type checking is mandatory.
- `moduleResolution: "bundler"`, `module: "esnext"`, `jsx: "react-jsx"`.
- Path alias `@/*` maps to `./src/*` — use this alias rather than relative `../../` imports when referencing other modules under `apps/web/src`.
- The `next` TypeScript plugin is registered under `compilerOptions.plugins`.
- `exclude` omits `node_modules`, `dist`, `multi-platform-hub/**/*`, and the `oxlint.*.mts` config files themselves.

Run a full project type check at any time with:

```bash
cd apps/web
npm run type-check
```

## Linting And Formatting

### Oxlint

The web app lints with [Oxlint](https://oxc.rs/) rather than ESLint or Biome. The active configuration lives in [`apps/web/oxlint.config.mts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/oxlint.config.mts), which is what both the editor extension and `npm run lint` load. It is built from the shared rule layers published by `@flamingo-stack/openframe-frontend-core/oxlint-config` (Next.js, Relay, and test presets), plus local blocks defined in `apps/web/lint-rules/`:

- `apps/web/lint-rules/component-shape.mjs`
- `apps/web/lint-rules/conventions.mjs`
- `apps/web/lint-rules/form-label-scale.mjs`
- `apps/web/lint-rules/no-graphql-folder.mjs`
- `apps/web/lint-rules/react-hook-form-needs-no-memo.mjs`
- `apps/web/lint-rules/relay-visit-key.mjs`

These are registered together in [`apps/web/lint-rules/index.mjs`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/lint-rules/index.mjs) under the `openframe/` rule namespace.

Common commands:

```bash
cd apps/web
npm run lint          # oxlint .
npm run lint:fix      # oxlint . --fix
npm run lint:types    # oxlint . --config oxlint.types.mts (type-aware rules, carries a backlog)
npm run lint:cycles   # node scripts/check-import-cycles.mjs
npm run lint:ci       # lint:cycles + oxlint . --config oxlint.ci.mts
```

A few conventions enforced by local rules worth knowing before you write code:

- **No raw `next/image`:** draw pictures through the shared core library's `SquareAvatar`, `EntityImage`, or the boxed `Image` from `@flamingo-stack/openframe-frontend-core/embed-shims` — `next/image` alone cannot load a gateway-hosted picture inside the native shells.
- **No new `src/graphql/` modules:** GraphQL operations live beside the components that read them; this folder only shrinks.
- **Shell globals only through `src/lib/platform.ts`:** check `isAppShell()` / `isMobileShell()` / `isDesktopShell()` rather than reading `window.Capacitor`, `window.__TAURI__`, etc. directly.
- **Unit size limits:** a file holds at most 300 lines of code, and a function at most 150 (blank lines and comments excluded), enforced as warnings with `--max-warnings 0` in CI.
- **Disable comments must say why:** an `oxlint-disable` comment without a reason is itself a lint violation.

### Prettier

Formatting rules come from [`apps/web/prettier.config.mjs`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/prettier.config.mjs), which re-exports the shared `@flamingo-stack/openframe-frontend-core/prettier-config` preset (120-column width, single quotes, trailing commas, avoided arrow parens) and adds Tailwind class-name sorting on top.

```bash
cd apps/web
npm run format        # prettier --check .
npm run format:fix    # prettier --write .
```

### PostCSS And Tailwind

[`apps/web/postcss.config.js`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/postcss.config.js) wires in the `tailwindcss` and `autoprefixer` plugins; `tailwindcss` itself is pinned at `3.4.19` in `devDependencies`.

## Environment Variables For Development

The web app's local environment variables are documented in [`apps/web/.env.example`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/.env.example). Copy it to a local `.env` (or `.env.local`) file inside `apps/web` before running the dev server, and adjust values for your setup.

| Variable | Default / Example | Purpose |
|---|---|---|
| `NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER` | `false` | Enables the global DevTicket observer for SSO authentication — automatic dev-ticket detection and exchange. |
| `NEXT_PUBLIC_AUTH_CHECK_INTERVAL` | `60000` | How often (in milliseconds) authentication status is checked. |
| `NEXT_PUBLIC_APP_MODE` | `oss-tenant` | One of `oss-tenant`, `saas-tenant`, `saas-shared` — selects the tenancy mode the frontend runs in. |
| `NEXT_PUBLIC_GTM_CONTAINER_ID` | *(empty)* | Google Tag Manager container ID. |
| `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` | *(empty)* | reCAPTCHA Enterprise site key used by the edge firewall to score password signup/reset. Unset is fine for OSS and local dev; a SaaS edge that enforces the check will refuse requests without it. |
| `NEXT_PUBLIC_BREW_CASK` | *(empty)* | Homebrew cask name the "Add device" Brew command installs (`flamingo-stack/openframe` tap). Unset resolves to the production cask `openframe-client`; set to `openframe-client@stage` or `openframe-client@dev` for those environments. |
| `NEXT_PUBLIC_SUPABASE_HOST` | *(empty; build default is set in `next.config.mjs`)* | The hub's Supabase project host, whose images load directly instead of through the image proxy. Only needed to point at a different Supabase project. |
| `NEXT_PUBLIC_FEATURE_SCRIPT_SCHEDULE` | `false` | Feature flag enabling script-scheduling functionality. |
| `NEXT_PUBLIC_PR_NUMBER_ENABLED` | `false` | Shows a PR-number field on the signup form, linking registrations to a git PR for testing. Enable only on dev environments. |

> All of these are build-time/public (`NEXT_PUBLIC_*`) variables inlined into the client bundle — never put secrets in this file.

### Mobile Environment Injection

The mobile shell does not use `apps/web/.env.example` directly; instead, `apps/mobile/scripts/inject-env.mjs` writes a `window.__ENV` bootstrap script into the static bundle's `www/index.html` at build time, reading from process environment variables such as `NEXT_PUBLIC_SHARED_HOST_URL`, `NEXT_PUBLIC_TENANT_HOST_URL`, `NEXT_PUBLIC_ENABLE_DEV_TICKET_OBSERVER`, `NEXT_PUBLIC_APP_MODE`, `NEXT_PUBLIC_MOBILE_APP_SCHEME`, and `NEXT_PUBLIC_MOBILE_AUTH_UI`. `NEXT_PUBLIC_SHARED_HOST_URL` is required — the script aborts the build if it is missing, since auth/discovery calls would otherwise resolve against `capacitor://localhost` and fail.

### Desktop Port And Dev Server

The web app's `dev` script (`apps/web/package.json`) reads the `PORT` shell variable, defaulting to `3000`:

```bash
cd apps/web
PORT=3000 npm run dev
```

## Dependency Highlights

The web app's `package.json` pins the primary frameworks and libraries you'll be working with day to day:

| Package | Version | Notes |
|---|---|---|
| `next` | 16.4.5 | Application framework |
| `react` / `react-dom` | 19.2.4 | UI runtime |
| `@flamingo-stack/openframe-frontend-core` | preview build `0.0.1124` | Shared component, hook, and lint-config library published from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) repository via `pkg.pr.new` |
| `react-relay` / `relay-runtime` / `relay-compiler` | 20.1.1 | GraphQL data layer against `/api/graphql` |
| `@tanstack/react-query` | 5.90.21 | REST and `/chat/graphql` data fetching |
| `zustand` | 5.0.11 | Client-side state stores (see `apps/web/src/stores`) |
| `react-hook-form` / `zod` / `@hookform/resolvers` | 7.71.1 / 4.6.6 / 5.2.2 | Form state and schema validation |
| `@xterm/xterm` | 6.0.0 | Terminal rendering for remote shell features |
| `@codemirror/*` | various | Code editor components (script editing, SQL/Python/JS language modes) |

The `@flamingo-stack/openframe-frontend-core` dependency is fetched from a pinned preview package URL rather than the npm registry; if you need to work against a local checkout of the library during development, the `core:link` / `core:unlink` scripts in `apps/web/package.json` wrap `yalc add` / `yalc remove` for that package.

On the Rust side, the desktop shell (`apps/desktop/src-tauri/Cargo.toml`) pins `async-nats` from the `flamingo-stack/nats.rs` fork (branch `main`, version `0.53.1`, `websockets` feature) and `openframe-common` from [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) at tag `v0.0.77` with the `notify` and `connect` features.

## Relay And GraphQL Workflow

Because the web app uses Relay against `/api/graphql`, a few extra steps are part of normal setup and iteration:

```bash
cd apps/web
npm run fetch-schema       # scripts/fetch-schema.mjs — refresh the local GraphQL schema
npm run relay               # relay-compiler — generate Relay artifacts once
npm run relay:watch         # relay-compiler --watch — regenerate on file changes
npm run generate-enums      # scripts/generate-schema-enums.mjs — regenerate schema enum constants
```

`npm run build` runs `generate-enums`, then `relay-compiler`, then `next-styles build`, so a production build always regenerates Relay artifacts from the current schema. Note that Relay and TanStack Query are used side by side deliberately — Relay for `/api/graphql`, React Query for REST and the separate `/chat/graphql` service — so do not expect one data layer to replace the other.

## Testing Tools

Unit and integration tests run on Vitest, plus a small set of Node's built-in test runner scripts for files that are plain ESM/CommonJS rather than React components:

```bash
cd apps/web
npm run test         # vitest run && npm run test:node
npm run test:watch   # vitest (watch mode)
npm run test:node    # node --test src/lib/*.test.mjs lint-rules/*.test.mjs
```

The mobile shell has its own Node-based test suite for the over-the-air update logic:

```bash
cd apps/mobile
npm run test   # node --test scripts/ota.test.mjs scripts/ota-fixtures.test.mjs scripts/ota-stamp.test.mjs
```

For a deeper look at testing conventions and coverage expectations, see [Testing](../testing/README.md).

## Additional Checks Worth Running Locally

A few `apps/web` scripts catch problems the lint configuration alone does not:

```bash
npm run check:loading            # scripts/check-page-skeletons.mjs
npm run check:loading-geometry   # scripts/check-loading-geometry.mjs
npm run css:budget:check         # next-styles budget --budget 37000
```

These validate that pages have matching loading-skeleton coverage and that per-route stylesheet size stays under budget, respectively — useful to run before opening a pull request.

## Where To Go Next

Once your tools are installed and your editor is configured, continue with [Local Development](./local-development.md) for day-to-day workflow guidance, or review [Architecture](../architecture/README.md) and the [Contributing Guidelines](../contributing/guidelines.md) before submitting changes. If anything in your setup does not match what this document describes, check the current [Getting Started: Prerequisites](../../getting-started/prerequisites.md) page.
