
# Contributing to OpenFrame OSS Frontend

Thank you for your interest in contributing to OpenFrame OSS Frontend. This guide covers how to set up a development environment, the branch and pull-request workflow, code style conventions, testing, and how to report a security issue.

OpenFrame OSS Frontend is a multi-app repository: the Next.js web console (`apps/web`), a Capacitor mobile shell (`apps/mobile`), and a Tauri desktop console (`apps/desktop`). It publishes the `openframe_console` cargo artifact (the desktop shell) and depends on two upstream repositories: `@flamingo-stack/openframe-frontend-core` from [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib), and `async_nats` from [NATS Rust Client](https://github.com/flamingo-stack/nats.rs). No other repository in the organization's dependency graph is currently recorded as consuming artifacts published from this one (coverage of that graph is partial, so this means "no known consumer," not a guarantee that none exists).

> This project does not use GitHub Issues or GitHub Discussions. Discussion, proposals, and questions are handled on the OpenMSP Slack community (`https://www.openmsp.ai/`, invite: `https://join.slack.com/t/openmsp/shared_invite/zt-36bl7mx0h-3~U2nFH6nqHqoTPXMaHEHA`).

---

## Setting Up a Development Environment

Full setup instructions — required tools, Node.js and npm versions, editor configuration, and environment variables — live in the development docs rather than here, to avoid two copies drifting apart:

- [Environment Setup](./docs/development/setup/environment.md) — tooling, IDE configuration, and environment variables for `apps/web`.
- [Local Development](./docs/development/setup/local-development.md) — cloning, installing dependencies, and running the web, desktop, and mobile apps locally.
- [Architecture Overview](./docs/development/architecture/README.md) — how the web app, shared core library, and native shells fit together.

If you are new to the project, start with [Prerequisites](./docs/getting-started/prerequisites.md) and [Quick Start](./docs/getting-started/quick-start.md) before working through the development setup docs above.

---

## Development Workflow

### Branches

There is no single mandated branch-naming scheme enforced by this repository's workflows, but two prefixes are reserved for automated pipelines and must not be reused for ordinary feature branches:

- `code-documentation/` — the documentation pipeline's own pull requests.
- `setup/` and `ai-fix/` — automation branches (installation and automated fixes).

Branches with no commits for 60 days are automatically deleted by a scheduled cleanup workflow (excluding protected branches), so keep active work pushed regularly.

### Opening a Pull Request

1. Branch from `main`.
2. Make your changes, following the code style conventions below.
3. Run the local checks before pushing (see the Review Checklist below) — the same checks the pre-commit hook and CI enforce will otherwise reject the push or the PR.
4. Open the pull request against `main` at [flamingo-stack/openframe-oss-frontend/pulls](https://github.com/flamingo-stack/openframe-oss-frontend/pulls).
5. CI runs `Openframe Test`, which builds and scans a Docker image for the web app when `apps/web`-relevant paths change, and `Flamingo Code Review`, which posts an automated review. On the first review request, check the box or comment `@flamingo-review` on the pull request to invite a pass; `@flamingo-review full` re-reviews the whole cumulative diff rather than just the incremental delta.
6. Address findings, push updates, and request a fresh review when ready.

### What CI Checks

For web changes (anything outside `apps/desktop/**` and `apps/mobile/**`) on a non-draft pull request with the `build` label, and always in the merge queue, CI builds a multi-arch (`linux/amd64`, `linux/arm64`) Docker image from `apps/web/Dockerfile`, scans it with Trivy, and — for pull request events — pushes a `pr-<number>` tagged image to `ghcr.io/flamingo-stack/openframe-oss-frontend/openframe-oss-frontend`. A fixable HIGH or CRITICAL finding from the scan fails the job. When a pull request closes, its `pr-<number>` images are deleted from the registry.

Merges into `main` also trigger a release workflow on push (building the web image and, for desktop-path changes, the Tauri shells), but publishing a GitHub Release itself only runs on an explicit manual dispatch, not automatically from a push.

### Code Ownership and Reviews

`.github/CODEOWNERS` assigns review responsibility:

- The whole repository defaults to `@flamingo-stack/frontend-engineers`, `@flamingo-stack/tech-leads`, and `@flamingo-stack/tech-heads-of`.
- `/apps/desktop/src-tauri/` additionally routes to `@flamingo-stack/client-engineers`.
- `/.github/CODEOWNERS` itself is owned by `@flamingo-stack/devops-engineers`.

Because CODEOWNERS uses last-match-wins, more specific paths are listed below broader ones — keep that ordering if you ever extend the file.

### Commit Messages

There is no commit-lint tool wired into this repository's hooks or CI, so no single template is checked mechanically on every commit. Write commit messages that:

- State what changed and, where it is not obvious, why.
- Reference the relevant module or feature domain at the start of the subject line when it helps reviewers orient quickly (for example, `feat(devices): ...` or a subject mentioning "dashboard" rather than only "fix bug").
- Avoid bundling unrelated changes — the pre-commit hook already blocks a commit containing files with partially staged (staged-plus-unstaged) edits, which naturally encourages atomic, reviewable commits.
- Keep history readable for `git log` and for CODEOWNERS-based review assignment.

Since this project tracks discussion on Slack rather than GitHub Issues, there are no issue numbers to reference; if a change responds to a Slack conversation, summarizing the decision in the commit body is more useful than a dangling reference.

---

## Code Style and Conventions

### Linting and Formatting Stack

The web app (`apps/web`) uses ESLint (flat config, `eslint.config.mjs`) plus Prettier (`prettier.config.mjs`), both sourced from the shared `@flamingo-stack/openframe-frontend-core/eslint-config` preset so this repository, the core library, and other Flamingo frontends share one rule set. `.vscode/extensions.json` recommends `esbenp.prettier-vscode` and `dbaeumer.vscode-eslint`, and explicitly marks `biomejs.biome` as unwanted — do not re-enable Biome locally; the project migrated off it.

`apps/web/eslint.config.mjs` layers four pieces in a load-bearing order: `next` (the base rule set from the shared preset), `relay` (fragment colocation and hook-argument rules), `tests` (Vitest-aware rules), and `prettierCompat` (always last, so it wins over any stylistic rule a future preset release might add). Narrow `files:`-scoped blocks turn off one rule for a named set of files with a comment explaining why. This pattern — fix the finding, or carry it in a named, documented, files-scoped exception — is itself an enforced rule: widening an existing exception to unrelated files, or disabling a rule globally, is a violation. Inline `eslint-disable` comments do nothing here: the shared config sets `noInlineConfig`, and the linter reports each one as an error.

Two ESLint configs exist for different speeds:

- `eslint.config.mjs` — the fast pass, no type-aware rules. This is what the editor loads and what `npm run lint` runs.
- `eslint.types.mjs` — the type-aware half, extending the fast pass. Run it before pushing with `npm run lint:types` (it needs a larger heap).

```bash
cd apps/web
npm run lint          # fast pass, cached, zero warnings allowed
npm run lint:fix      # fast pass with autofix
npm run lint:types    # type-aware pass (run before pushing)
npm run lint:cycles   # import-cycle check
npm run lint:ci       # the exact set CI and the pre-commit hook enforce
npm run format        # prettier --check .
npm run format:fix    # prettier --write .
npm run type-check    # tsc --noEmit
```

`eslint.ci.mjs` is the fast pass minus `relay/unused-fields` — the one rule still carrying a backlog. Do not add further rules to that exclusion list.

### Formatting

Prettier settings come entirely from the shared preset (120 columns, single quotes, trailing commas, avoided arrow parens), plus Tailwind class sorting on top. `apps/web/prettier.config.mjs` re-exports the shared config unchanged — do not add repository-specific overrides unless genuinely necessary. Import ordering is handled by the `perfectionist/sort-imports` ESLint rule, not the editor's own "Organize Imports" action.

### TypeScript Conventions

`apps/web/tsconfig.json` enables `strict` mode, targets ES6, and uses the `@/*` path alias mapped to `./src/*`. Keep new code consistent with strict-mode expectations: avoid `any` (prefer `unknown` with type guards), avoid type assertions and non-null assertions unless necessary and commented, and handle `null`/`undefined` explicitly.

### File Naming

| Type | Convention | Example |
|------|-----------|---------|
| React components | `kebab-case.tsx` | `device-details-view.tsx` |
| React hooks | `use-*.ts` or `use-*.tsx` | `use-device-details.ts` |
| Utility functions | `kebab-case.ts` | `device-action-utils.ts` |
| Type definitions | `*.types.ts` | `device.types.ts` |
| GraphQL queries | `*-queries.ts` or `*-relay.ts` | `devices-queries.ts` |
| Zustand stores | `*-store.ts` | `mingo-messages-store.ts` |

### Architectural Conventions Enforced by Review

Beyond ESLint, several structural conventions are enforced by the organization's code review rules:

- **GraphQL data fetching goes through react-relay.** New fetches against `/api/graphql` use `useLazyLoadQuery`, `useFragment`, `usePaginationFragment`, or `useMutation` — run `npm run relay` and commit the generated artifacts. `@tanstack/react-query` is reserved for REST APIs and legacy GraphQL code not yet migrated. The one standing exception is the `/chat/graphql` domain (tickets, Mingo, AI settings), which stays on raw POST through `apiClient` permanently.
- **Relay fragments are colocated**: a component declares its own fragment in its own file and reads it with `useFragment`; a table owns its query and pagination fragment. Shared row shapes are declared once as `@inline` fragments and read through a plain mapper function, never a hand-written structural interface.
- **A shell bridge change moves both sides in one PR**: a Tauri command or Capacitor plugin method added, renamed, or removed updates `apps/web/src/lib/native-shell.ts` together with the shell implementation (`apps/desktop/src-tauri/**` for desktop, the iOS/Android plugin sources for mobile) in the same pull request. A new Tauri command is also registered in `apps/desktop/src-tauri/build.rs` and, if a page calls it, added to the Tauri capabilities file.
- **No per-event React state updates on high-frequency gestures**: pointer/mouse/touch move, wheel, scroll, and drag handlers that affect layout write directly to the DOM (or a ref) during the gesture and commit to React state once, on gesture end.
- **Performance claims on render paths cite WebKit measurements**, not only Chrome — the desktop shell and iOS app both run on WKWebView.

Before writing non-trivial code, check [Architecture Overview](./docs/development/architecture/README.md) for the module you are touching.

### Security-Relevant Conventions

A few conventions matter enough to call out here; see [Security](./docs/development/security/README.md) for the full picture:

- Never persist tokens through `useAuthStore` — only `user`, `isAuthenticated`, and `tenantId` belong in its persisted state.
- Never treat a non-`401`/`403` response as "signed out" — route failures through the existing transient/terminal classification.
- Never add a native bridge method that accepts an unrestricted URL or token value from JavaScript without a scheme/host/path allow-list.
- All form inputs are validated with Zod schemas (`react-hook-form` + `@hookform/resolvers` + `zod`), and anything that could go stale between a debounced check and submission is re-validated at submit time.
- `NEXT_PUBLIC_*` variables are visible to every user in the browser — never put secrets there.
- Never log access tokens, refresh tokens, or user credentials.

---

## Running and Writing Tests

Full details — suite layout, CI gating, and per-platform conventions — are in [Testing](./docs/development/testing/README.md). Summary for day-to-day work:

### Web App (`apps/web`)

Two parallel mechanisms: Vitest for `.ts`/`.tsx` files under `src/**` (config in `vitest.config.mts`, environment `jsdom`), and Node's built-in test runner for `src/lib/*.test.mjs` files that `import 'node:test'` directly.

```bash
cd apps/web
npm run test         # vitest run && npm run test:node
npx vitest run        # Vitest suite only, once
npm run test:watch    # Vitest in watch mode
npm run test:node     # node:test suite only
```

Co-locate a new test with the module it covers, using `*.test.ts`/`*.test.tsx`. Because `globals: false` is set in Vitest's config, import test primitives explicitly:

```typescript
import { describe, it, expect, vi } from 'vitest';
```

For routing or query-parameter assertions, use the registered mocks from the frontend-core Vitest setup (`setMockSearchParams`, `mockReplace`, `mockPush`) rather than mocking `next/navigation` directly, since application code reads navigation hooks from an embed shim.

### Mobile App (`apps/mobile`)

Android has three JUnit layers: plain JVM unit tests under `apps/mobile/android/app/src/test`, shared cases under `apps/mobile/android/app/src/sharedTest` consumed by both JVM and instrumented runs, and instrumented tests under `apps/mobile/android/app/src/androidTest` that require a device or emulator (for behavior tied to Android's security provider or filesystem).

```bash
cd apps/mobile/android
./gradlew test                  # JVM unit tests
./gradlew connectedAndroidTest  # instrumented tests (device/emulator required)
```

The mobile app's own Node-side OTA tooling tests run with:

```bash
cd apps/mobile
npm run test   # node --test scripts/ota.test.mjs scripts/ota-fixtures.test.mjs scripts/ota-stamp.test.mjs
```

### Desktop App (`apps/desktop`)

Standard Rust convention — `#[cfg(test)]` modules inside the relevant source file under `apps/desktop/src-tauri/src/`:

```bash
cd apps/desktop/src-tauri
cargo test
```

### Coverage Expectations

No numeric coverage threshold or coverage-reporting tool is configured in this repository. In its absence, apply the repository's evidenced expectations: new hooks and utilities under `apps/web/src` should get a co-located test exercising both the success path and at least one failure/edge path; OTA and update-store changes on mobile must preserve the three-way distinction between "missing," "malformed/recoverable," and "present but unreadable" state; and CI's Trivy scan on the built web Docker image is a hard gate on HIGH/CRITICAL findings for every pull request.

---

## Review Checklist

### Pre-Commit Hook

`.husky/pre-commit` runs automatically on every commit (installed via the `prepare` script in `apps/web/package.json`). It operates only on staged `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, and `.cjs` files under `apps/web`, and:

1. Refuses the commit if any staged file also has further unstaged edits.
2. Runs ESLint with `eslint.ci.mjs` (`--max-warnings 0`) over the staged files.
3. Runs Prettier's `--check` over the staged files.
4. Runs `tsc --noEmit`, filtered to diagnostics anchored in the staged files.

Fix reported issues (or run `npm run lint:fix` / `npm run format:fix`) rather than bypassing the hook.

### Manual Checklist Before Opening a Pull Request

Run these from `apps/web` before pushing:

```bash
npm run lint         # fast ESLint pass
npm run lint:types   # type-aware ESLint pass (needs the larger heap)
npm run format       # Prettier check
npm run type-check   # tsc --noEmit
npm run test         # vitest run + node:test suite
npm run relay        # regenerate Relay artifacts if you touched GraphQL fragments/queries/mutations
npm run build        # verify the build passes
```

Additional scripts worth running depending on what changed: `npm run lint:cycles` (import cycles), `npm run check:loading` (page skeleton conventions for a new or changed loading state), and `npm run css:budget:check` (Tailwind CSS output budget, if you added significant styling).

### Checklist for Reviewers

- **Lint and type cleanliness** — confirm the author ran `lint:types`, which the fast pass and editor do not cover.
- **Relay colocation** — new GraphQL reads use `react-relay` hooks and colocate their fragment with the component that reads it, with `/chat/graphql` being the one standing exception.
- **ESLint exceptions are justified** in `eslint.config.mjs` — any new `files:`-scoped override carries a comment explaining why, rather than silencing a rule globally or widening an existing block.
- **Shell bridge changes are complete** — a new or changed Tauri command or Capacitor plugin method updates `native-shell.ts`, the shell implementation, and (for Tauri) `build.rs` and the capabilities file together.
- **High-frequency gesture handlers** avoid per-event `setState`.
- **Performance claims cite WebKit, not Chrome alone**, for render-heavy surfaces.
- **CODEOWNERS routing** — reviewers include the owning team for the paths touched.
- **Commit hygiene** — changes are scoped, and messages describe intent.
- **No reintroduction of Biome.**
- **Docker/image impact** — if the change affects `apps/web/Dockerfile` or build-time dependencies, confirm the Trivy scan passes without a fixable HIGH/CRITICAL finding.
- **No hardcoded credentials, secrets, or tokens**, and no `console.log` of tokens or credentials.
- **Form inputs validated with Zod**, and API calls go through `apiClient` rather than a raw `fetch` for protected endpoints.

---

## Reporting Security Issues

Do not open a pull request, issue, or community post for a security vulnerability. Follow the process in [SECURITY.md](./SECURITY.md), which covers how to report, what to expect, and the program's scope.

---

## Where to Find More Documentation

- [Development Hub](./docs/development/README.md) — the entry point for environment setup, architecture, testing, and security docs.
- [Architecture Overview](./docs/development/architecture/README.md) — how the web app, native shells, and shared core library fit together.
- [Security](./docs/development/security/README.md) — authentication, token handling, and secure-storage practices.
- [Getting Started](./docs/getting-started/introduction.md) and [Quick Start](./docs/getting-started/quick-start.md) — onboarding for running the app.
- [docs/README.md](./docs/README.md) — the documentation index.

---

*Thank you for contributing to OpenFrame OSS. Every improvement helps MSPs worldwide.*
