# Contributing to OpenFrame OSS Frontend

Thank you for your interest in contributing to OpenFrame OSS Frontend. This guide covers how to set up a development environment, the branch and pull-request workflow, code style conventions, testing, and how to report a security issue.

OpenFrame OSS Frontend is a multi-app repository: the Next.js web console (`apps/web`), a Capacitor mobile shell (`apps/mobile`), and a Tauri desktop console (`apps/desktop`). It publishes the `openframe_console` cargo artifact (version `0.1.0`, the desktop shell) and pins two upstream dependencies from [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) — `@flamingo-stack/openframe-frontend-core` (npm) and `openframe_common` (cargo, `v0.0.77`) — plus `async_nats` (cargo, `0.53.1`) from [NATS Rust Client](https://github.com/flamingo-stack/nats.rs). According to the repository ecosystem graph, no other repository is currently recorded as consuming this repository's published artifact, and coverage of that graph is partial (CodeWiki, Homebrew Openframe, MeshAgent, MeshCentral, NATS Rust Client, OpenFrame CLI, Registry, and osquery have no fresh snapshot) — so an empty consumer list is "no known consumer," not a guarantee that none exists.

> This project does not use GitHub Issues or GitHub Discussions. Discussion, proposals, and questions are handled on the OpenMSP Slack community (https://www.openmsp.ai/, invite: https://join.slack.com/t/openmsp/shared_invite/zt-36bl7mx0h-3~U2nFH6nqHqoTPXMaHEHA). Open a pull request directly for code changes.

---

## Setting Up a Development Environment

Full setup instructions — required tools, Node.js and npm versions, editor configuration, and environment variables — live in the development docs rather than here, to avoid two copies drifting apart:

- [Environment Setup](./docs/development/setup/environment.md) — tooling, IDE configuration, and environment variables for `apps/web`.
- [Local Development](./docs/development/setup/local-development.md) — cloning, installing dependencies, and running the web, desktop, and mobile apps locally.
- [Architecture Overview](./docs/development/architecture/README.md) — how the web app, shared core library, and native shells fit together.

If you are new to the project, start with [Introduction](./docs/getting-started/introduction.md), [Prerequisites](./docs/getting-started/prerequisites.md) and [Quick Start](./docs/getting-started/quick-start.md) before working through the development setup docs above.

---

## Development Workflow

### Branches

There is no single mandated branch-naming scheme beyond what CI workflows key off of, but the following prefixes have special meaning to automation and should not be reused for manual work:

- `ai-fix/*` — reserved for automated fix branches.
- `setup/*` — reserved for repository setup automation.
- `code-documentation/*` — reserved for the automated documentation pipeline's branches.

Name your feature or fix branch descriptively for the change it carries — referencing the app area touched (`devices`, `customers`, `cloud-tenant-management`, `chat`, and so on, matching the directory structure under `apps/web/src/app`) is the convention in this monorepo.

The `Cleanup` workflow (`.github/workflows/cleanup.yml`) runs daily and removes any unprotected branch with no commit in the last 60 days, so keep active work pushed regularly or expect the branch to be deleted once it goes quiet.

### Opening a Pull Request

1. Branch from `main`.
2. Make your change, keeping it scoped — the unit-size and component-shape lint limits (see Code Style below) exist partly so a single PR stays reviewable.
3. Run the local checks before pushing (see the Review Checklist below); the pre-commit hook (`.husky/pre-commit`) runs a subset of these automatically on staged files.
4. Open the pull request against `main` at [flamingo-stack/openframe-oss-frontend/pulls](https://github.com/flamingo-stack/openframe-oss-frontend/pulls).
5. CI runs `Openframe Test` (`.github/workflows/test.yml`), which builds and Trivy-scans a PR image of the web app when `apps/web` changes are detected and the `build` label is applied, and `🦩 flamingo Code Review`, which reviews the diff.
6. Ask for a review, or trigger one explicitly: commenting `@flamingo-review` on the PR asks for an incremental review of what changed since the last pass; `@flamingo-review full` re-reads the whole cumulative diff. Checking the checkbox in the bot's own summary comment does the same thing without typing a command.
7. Address findings, push updates, and merge once checks are green and the PR is approved.

### What Happens On Merge

Once a change lands on `main`, pushes (excluding changes under `docs/**` and `**.md`) trigger the code-graph rebuild and, separately, the `Openframe Release` workflow (`.github/workflows/release.yml`) builds and pushes the frontend image to `ghcr.io/flamingo-stack/openframe-oss-frontend/openframe-oss-frontend` (tagged `latest` on every push to `main`, plus a semantic version tag on an explicit release dispatch). Desktop and mobile artifacts are built the same way when their paths change or a release is dispatched manually. You do not need to do anything for this beyond merging a clean PR.

### Required Checks

PRs that touch `apps/web` build a Docker image and run a Trivy vulnerability scan (`.github/workflows/test.yml`, job `Test Frontend`) — a fixable HIGH or CRITICAL finding fails the job. PRs that touch `apps/desktop/**` or `.github/steps/rust-setup` additionally exercise the desktop build path via the same workflow's path filters.

---

## Code Style and Conventions

### Tooling: Oxlint and Prettier, Not ESLint or Biome

This app lints with **Oxlint** alone and formats with **Prettier**. There is no ESLint and no Biome here — both are explicitly disabled in `.vscode/settings.json` (`"eslint.enable": false`, `"biome.enabled": false`) so a globally installed extension does not fight the project's own configuration.

- `apps/web/oxlint.config.mts` is what the editor and `npm run lint` load. It composes shared rule blocks from `@flamingo-stack/openframe-frontend-core/oxlint-config` (plus its `next` and `relay` variants) and `@flamingo-stack/openframe-frontend-core/oxlint-config/tests`, then layers this repository's own blocks from `apps/web/lint-rules/` on top.
- `apps/web/oxlint.ci.mts` is what CI and the pre-commit hook enforce — the same rule set minus one backlog rule (`relay/unused-fields`). Do not add further rules to that exclusion (**OFFE-006**).
- `apps/web/oxlint.types.mts` extends the base config with rules that need type information and still carry a backlog; it runs separately via `npm run lint:types`.
- `apps/web/prettier.config.mjs` re-exports the shared `@flamingo-stack/openframe-frontend-core/prettier-config` preset (120 columns, single quotes, trailing commas, avoided arrow parens) plus Tailwind class sorting. There is nothing repo-specific to add there — keep it that way.

Useful scripts from `apps/web/package.json`:

```bash
npm run lint          # oxlint .
npm run lint:fix      # oxlint . --fix
npm run lint:types    # oxlint . --config oxlint.types.mts
npm run lint:cycles   # import-cycle check
npm run lint:ci       # lint:cycles + oxlint . --config oxlint.ci.mts (the CI gate)
npm run format        # prettier --check .
npm run format:fix    # prettier --write .
npm run type-check    # tsc --noEmit
npm run test          # vitest run && npm run test:node
```

### Conventions Enforced By Local Lint Blocks

These are repository-specific rules defined in `apps/web/oxlint.config.mts` and `apps/web/lint-rules/`. Know them before you write code that might trip one:

- **No `next/image` directly.** Draw pictures with the core lib's `SquareAvatar`, `EntityImage`, or the boxed `Image` from `@flamingo-stack/openframe-frontend-core/embed-shims` — `next/image` alone cannot load a gateway picture in the native (desktop/mobile) shells.
- **No spinners from the restricted list** (`NO_SPINNERS`, defined in `apps/web/lint-rules/conventions.mjs`) — use the shared loading-standard primitives instead.
- **Unit size.** A file holds at most 300 lines of code; a function, component, or hook holds at most 150 — blank lines and comments excluded (`max-lines`, `max-lines-per-function`). This is a `warn`-level rule, but CI runs with `--max-warnings 0`, so it still blocks a PR.
- **Component shape.** A component takes at most 10 props; a component or hook runs at most 3 effects of its own (`openframe/component-shape`).
- **Shell globals go through `platform.ts`.** Never read `window.Capacitor`, `window.__TAURI__`, `window.__TAURI_INTERNALS__`, or `window.__OPENFRAME_SHELL__` directly. Use `src/lib/platform.ts` (`isAppShell()` / `isMobileShell()` / `isDesktopShell()`) or `native-shell.ts`.
- **No new modules under `src/graphql/`.** Operations live with their readers; that folder only shrinks (`openframe/no-graphql-folder`).
- **Relay visit-key discipline.** A `store-and-network` read composes its boundary's key, or an interrupted visit leaves its answer for the next one (`openframe/relay-visit-key`).
- **Form label scale.** Dashboard forms use the core lib's `large` field-label size consistently (`openframe/form-label-scale`); auth pages under `src/app/(auth)/**` are exempt.
- **react-hook-form needs no memo.** Enforced wherever the form hooks are used (`openframe/react-hook-form-needs-no-memo`), since `react-hook-form` mutates `control` and proxies `formState` in ways the React Compiler's memoization cannot observe.
- **Accessibility.** `eslint-plugin-jsx-a11y`'s recommended rule set is enforced on top of the Next.js preset's six rules across `src/**/*.tsx` — WCAG 2.1 AA is a requirement. Beyond what lint catches mechanically, the reviewer checks that every control is keyboard-reachable and named, that focus lands and returns around dialogs/menus, and that state is announced (see organization rule `A11Y-001`).
- **Restricted syntax.** A shared block in `apps/web/lint-rules/conventions.mjs` covers things like: `NEXT_PUBLIC_*` env vars accessed only through the runtime-env helper, Open Design System colour tokens used only as tokens (not raw class strings), internal URLs referenced only through the shared `routes` module, and no new raw POST calls to `/api/graphql`.

### Disabling a Rule Requires a Stated Reason, in the File

When a lint finding genuinely does not apply, fix it or excuse it — but the excuse is a comment in the file it is about, naming the rule and explaining why the code is correct, never a blanket rule turned off app-wide or a new path added to `apps/web/oxlint.config.mts`'s exclusions (organization rule **OFFE-006**):

```typescript
/* oxlint-disable relay/unused-fields -- backlog: field consumed by a not-yet-migrated screen, see TICKET-123 */
```

or, for a single line:

```typescript
// oxlint-disable-next-line no-console -- intentional debug trace, removed before release
```

A reason that only says "the rule is in the way" is not acceptable, and lint itself refuses a disable comment with no reason and one that nothing needs. `eslint-disable` comments do nothing in this repository — only Oxlint runs.

### Single Source Of Truth

Every constant, label, threshold, formatter, parser, or computed value should have exactly one owner that everything else imports or reads (organization rule **SSOT-001**). Before adding a new helper, a new label map, or a new formatter, check whether the core library (`@flamingo-stack/openframe-frontend-core`) or an existing module in this repo already owns it — a second copy that happens to agree today is still a defect, because a future change to one will silently miss the other. Re-exporting is not a fix: import from the module that actually defines the value.

### Every New Import Must Resolve

An import added by a change must resolve to a local file (through the `@/*` alias), a declared dependency, or a symbol published by another managed repository — never a phantom module (organization rule **IMPORT-001**).

### Route Handlers Stay Thin

An `app/api/**/route.ts` handler declares its contract (inline validation of what comes in) and delegates to exactly one function in a service or data layer; it does not branch on the caller or combine multiple service calls itself (organization rule **ROUTE-001**). The decision of whether a caller may read or change a record, and the corresponding audit log line, belongs inside that service or data function, never inside the route (organization rule **AUDIT-001**).

### TypeScript Configuration

`apps/web/tsconfig.json` targets `ES6`, uses `strict: true`, `jsx: react-jsx`, and the `@/*` path alias resolving to `apps/web/src/*`. Keep new code compiling cleanly under `npm run type-check`; the pre-commit hook also runs `tsc --noEmit` and will block a commit on new type errors in staged files.

---

## Running and Writing Tests

Full details — suite layout, CI gating, and per-platform conventions — are in [Testing](./docs/development/testing/README.md). Summary for day-to-day work:

### Web App (`apps/web`)

Two parallel mechanisms: Vitest for `.ts`/`.tsx` files under `src/**` (config in `vitest.config.mts`, environment `jsdom`), and Node's built-in test runner for `src/lib/*.test.mjs` and `lint-rules/*.test.mjs` files that `import 'node:test'` directly.

```bash
cd apps/web
npm run test         # vitest run && npm run test:node
npm run test:watch   # vitest (watch mode)
npm run test:node    # node --test src/lib/*.test.mjs lint-rules/*.test.mjs
```

Co-locate a new test with the module it covers, named `<module>.test.ts` or `<module>.test.tsx`; Vitest's `include` glob picks these up automatically, no registration step needed. A new oxlint rule added to `apps/web/lint-rules/index.mjs` should carry its own `<rule-name>.test.mjs` file beside the rule implementation.

### Mobile App (`apps/mobile`)

The mobile shell's OTA (over-the-air update) logic is pure Node.js, tested with the built-in runner:

```bash
cd apps/mobile
npm run test   # node --test scripts/ota.test.mjs scripts/ota-fixtures.test.mjs scripts/ota-stamp.test.mjs
```

Node's test runner requires each file to be explicitly named on that command line; adding a new `.test.mjs` file alone will not be picked up unless it is also added to that script entry.

The Android native shell has two further, independent JUnit layers, both under `apps/mobile/android/app/src`: plain JVM unit tests (`src/test/java`) for pure logic, and instrumented tests (`src/androidTest/java`, `AndroidJUnit4`) for behavior tied to Android's real security provider or filesystem. Cases meaningful on both runtimes live in `src/sharedTest/java/ai/openframe/mobile/ota/SharedCases.java`, driven by JSON fixtures under `apps/mobile/ota/fixtures`.

```bash
cd apps/mobile/android
./gradlew test                  # JVM unit tests
./gradlew connectedAndroidTest  # instrumented tests (device/emulator required)
```

### Desktop App (`apps/desktop`)

No dedicated `test` script is defined in `apps/desktop/package.json`; Rust-side coverage runs through the crate's own toolchain conventions:

```bash
cd apps/desktop
make test
```

`make test` runs `web-placeholder` first (so the crate can compile without a real web export), then `cargo test` inside `src-tauri`.

### Coverage Expectations

No numeric coverage threshold, coverage reporter, or coverage-gating CI step is configured for this repository: `apps/web/vitest.config.mts` has no `coverage` block, and `.github/workflows/test.yml` does not invoke a coverage command. In its absence, treat the functional expectation as the real gate: a pull request that changes behavior in `apps/web/src`, `apps/mobile/scripts`, or `apps/mobile/android/app/src` should keep the existing suite for that area green, and a new hook or utility should ship a co-located test covering both the success path and at least one failure/edge path. The per-app `npm run test` commands above — plus the relevant Gradle test task for Android changes — are the authoritative local gate before pushing, since CI's `Openframe Test` workflow builds and Trivy-scans the Docker image rather than invoking these test commands itself.

---

## Reporting Security Issues

Do not open a public GitHub issue, pull request, or Slack post for a security report. See [SECURITY.md](./SECURITY.md) for the full vulnerability-disclosure policy, including how to report to `security@flamingo.run`, what to expect in response, and which parts of the flamingo-stack organization are in scope.

For the application-level security practices enforced inside this repository — the auth-stub boundary, native-shell token custody, input validation conventions, and the review checklist for security-sensitive changes — see [Security](./docs/development/security/README.md).

---

## Where To Find More Documentation

Start at [docs/README.md](./docs/README.md) for the full documentation index. Within this repository's docs, the most relevant entry points for contributors are:

- [Development Overview](./docs/development/README.md) — entry point for building, testing, and contributing.
- [Architecture Overview](./docs/development/architecture/README.md) — how `apps/web`, `apps/desktop`, and `apps/mobile` relate to each other and to `@flamingo-stack/openframe-frontend-core`.
- [Environment Setup](./docs/development/setup/environment.md) and [Local Development](./docs/development/setup/local-development.md) — tooling and day-to-day commands.
- [Testing](./docs/development/testing/README.md) — full suite layout and CI expectations.
- [Security](./docs/development/security/README.md) — authentication, token custody, and secure-storage conventions.
- [Introduction](./docs/getting-started/introduction.md), [Prerequisites](./docs/getting-started/prerequisites.md), [Quick Start](./docs/getting-started/quick-start.md), and [First Steps](./docs/getting-started/first-steps.md) — onboarding for new contributors.
