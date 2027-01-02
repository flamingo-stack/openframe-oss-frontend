
# Contributing Guidelines

OpenFrame OSS Frontend (`flamingo-stack/openframe-oss-frontend`) is the unified web, desktop, and mobile frontend for OpenFrame, the AI-driven MSP platform behind Flamingo. This document sets the conventions contributors follow: code style, branching, commit messages, and the checklist a change should pass before review.

> This repository publishes the `openframe_console` cargo artifact (the desktop shell) at version `0.1.0` and pins `@flamingo-stack/openframe-frontend-core` and `openframe_common` from [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib), plus `async_nats` from [NATS Rust Client](https://github.com/flamingo-stack/nats.rs). The code-graph index currently has no recorded downstream consumers of this repository, and coverage is partial for several related repositories (CodeWiki, Homebrew Openframe, MeshAgent, MeshCentral, NATS Rust Client, OpenFrame CLI, Registry, osquery) — an empty consumer list does not prove nothing depends on this code, only that the graph has nothing fresh to show.

## Before You Start

- Read `../README.md` for the development workflow overview, `../setup/environment.md` for environment configuration, and `../setup/local-development.md` for running the apps locally.
- There are no GitHub Issues or GitHub Discussions on this project. Coordination happens on the OpenMSP Slack community (https://www.openmsp.ai/, invite: https://join.slack.com/t/openmsp/shared_invite/zt-36bl7mx0h-3~U2nFH6nqHqoTPXMaHEHA). Open a pull request directly for code changes; use Slack for design discussion, questions, and anything that is not itself a change.

## Repository Layout Relevant to Contributors

The repository is a monorepo with three app shells sharing one web core:

| Path | What it is |
|---|---|
| `apps/web` | The Next.js web application (`apps/web/package.json`, name `openframe-frontend`). Source lives under `apps/web/src`. |
| `apps/desktop` | The Tauri desktop shell (`openframe-console`), Rust source in `apps/desktop/src-tauri/src`. |
| `apps/mobile` | The Capacitor mobile shell, Java/Kotlin native glue under `apps/mobile/android`, OTA scripts under `apps/mobile/scripts`. |

Most frontend contributions happen in `apps/web/src`. Lint configuration, Prettier configuration, and repository-specific lint rules live in `apps/web/oxlint.config.mts`, `apps/web/oxlint.ci.mts`, `apps/web/oxlint.types.mts`, `apps/web/prettier.config.mjs`, and `apps/web/lint-rules/`.

## Code Style and Conventions

### Tooling: Oxlint and Prettier, Not ESLint or Biome

This app lints with **Oxlint** alone and formats with **Prettier**. There is no ESLint and no Biome here — both are explicitly disabled in `.vscode/settings.json` (`"eslint.enable": false`, `"biome.enabled": false`) so a globally installed extension does not fight the project's own configuration.

- `apps/web/oxlint.config.mts` is what the editor and `npm run lint` load.
- `apps/web/oxlint.ci.mts` is what CI and the pre-commit hook enforce — the same rule set as the editor config, minus one backlog rule (`relay/unused-fields`).
- `apps/web/oxlint.types.mts` extends the base config with rules that need type information and still carry a backlog; it is run separately via `npm run lint:types`.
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

### Shared Rules Come From the Core Library, Not This Repo

`apps/web/oxlint.config.mts` composes rule blocks from `@flamingo-stack/openframe-frontend-core/oxlint-config` (plus its `next` and `relay` variants) and `@flamingo-stack/openframe-frontend-core/oxlint-config/tests`. Nothing that the shared config already enforces is restated locally — only what is genuinely local to this app is added, and each local block documents *why* it exists. When you add a new lint block, follow that pattern: scope it to the files it is actually about (`files`/`ignores` globs) and explain the reasoning in a comment, the same way the existing blocks do (for example `openframe-frontend/restricted-imports`, `openframe-frontend/shell-globals-through-platform`, `openframe-frontend/component-shape`).

### Conventions Enforced by Local Lint Blocks

These are repository-specific rules defined in `apps/web/oxlint.config.mts` and `apps/web/lint-rules/`. Know them before you write code that might trip one:

- **No `next/image` directly.** Draw pictures with the core lib's `SquareAvatar`, `EntityImage`, or the boxed `Image` from `@flamingo-stack/openframe-frontend-core/embed-shims`. `next/image` alone cannot load a gateway picture in the native (desktop/mobile) shells. See "Images and Avatars" in `apps/web/CLAUDE.md` (referenced by the rule; consult it if present in your checkout).
- **No spinners from the restricted list** (`NO_SPINNERS`, defined in `apps/web/lint-rules/conventions.mjs`) — use the shared loading-standard primitives instead.
- **Unit size.** A file holds at most 300 lines of code; a function, component, or hook holds at most 150 — blank lines and comments excluded (`max-lines`, `max-lines-per-function`). Past that, split by responsibility. This is a `warn`-level rule, but CI runs with `--max-warnings 0`, so it still blocks a PR.
- **Component shape.** A component takes at most 10 props; a component or hook runs at most 3 effects of its own (`openframe/component-shape`). Past that, it is doing more than one thing.
- **Shell globals go through `platform.ts`.** Never read `window.Capacitor`, `window.__TAURI__`, `window.__TAURI_INTERNALS__`, or `window.__OPENFRAME_SHELL__` directly. Ask `src/lib/platform.ts` (`isAppShell()` / `isMobileShell()` / `isDesktopShell()`) or use `native-shell.ts`.
- **No new modules under `src/graphql/`.** Operations live with their readers; that folder only shrinks (`openframe/no-graphql-folder`).
- **Relay visit-key discipline.** A `store-and-network` read composes its boundary's key, or an interrupted visit leaves its answer for the next one (`openframe/relay-visit-key`).
- **Form label scale.** Dashboard forms use the core lib's `large` field-label size consistently (`openframe/form-label-scale`); auth pages under `src/app/(auth)/**` are exempt and keep the library default.
- **react-hook-form needs no memo.** `react-hook-form` mutates `control` and proxies `formState` in ways the React Compiler's memoization cannot observe, so `openframe/react-hook-form-needs-no-memo` is enforced wherever the form hooks are used.
- **Accessibility.** `eslint-plugin-jsx-a11y`'s recommended rule set is enforced on top of the Next.js preset's six rules across `src/**/*.tsx` — WCAG 2.1 AA is a requirement here. Lint catches what it can; the reviewer judges what it cannot (focus that lands and returns, announced state, contrast).
- **Restricted syntax.** A shared block of mechanical conventions (in `apps/web/lint-rules/conventions.mjs`) covers things like: `NEXT_PUBLIC_*` env vars accessed only through the runtime-env helper, Open Design System colour tokens used only as tokens (not raw class strings), internal URLs referenced only through the shared `routes` module, and no new raw POST calls to `/api/graphql`.

### Disabling a Rule Requires a Stated Reason, in the File

When a lint finding genuinely does not apply, fix it or excuse it — but the excuse is a comment in the file it is about, naming the rule and explaining why the code is correct, never a blanket rule turned off app-wide or a new path added to `apps/web/oxlint.config.mts`'s exclusions:

```typescript
/* oxlint-disable relay/unused-fields -- backlog: field consumed by a not-yet-migrated screen, see TICKET-123 */
```

or, for a single line:

```typescript
// oxlint-disable-next-line no-console -- intentional debug trace, removed before release
```

A reason that only says "the rule is in the way" is not acceptable, and lint itself refuses a disable comment with no reason and one that nothing needs. `eslint-disable` comments do nothing in this repository — only Oxlint runs.

### Single Source of Truth

Every constant, label, threshold, formatter, parser, or computed value should have exactly one owner that everything else imports or reads. Before adding a new helper, a new label map, or a new formatter, check whether the core library (`@flamingo-stack/openframe-frontend-core`) or an existing module in this repo already owns it — a second copy that happens to agree today is still a defect, because a future change to one will silently miss the other. Re-exporting is not a fix; import from the module that actually defines the value.

### TypeScript Configuration

`apps/web/tsconfig.json` targets `ES6`, uses `strict: true`, `jsx: react-jsx`, and the `@/*` path alias resolving to `apps/web/src/*`. Keep new code compiling cleanly under `npm run type-check`; the pre-commit hook also runs `tsc --noEmit` and will block a commit on new type errors in staged files.

## Branch Naming and PR Process

### Branches

This repository does not enforce a single rigid naming scheme beyond what the CI workflows key off of, but branches with the following prefixes have special meaning to automation and should not be reused for manual work:

- `ai-fix/*` — reserved for automated fix branches.
- `setup/*` — reserved for repository setup automation.
- `code-documentation/*` — reserved for the automated documentation pipeline's branches.

Name your feature or fix branch descriptively for the change it carries (for example, referencing the area touched — `devices`, `customers`, `cloud-tenant-management`, `chat`, and so on — matches the directory structure under `apps/web/src/app`).

Stale branches are deleted automatically: the `Cleanup` workflow (`.github/workflows/cleanup.yml`) runs daily and removes any unprotected branch with no commit in the last 60 days. Keep your branch active or expect it to be cleaned up once it goes quiet.

### Opening a Pull Request

1. Branch from `main`.
2. Make your change, keeping it scoped — unit-size and component-shape limits exist partly so a single PR stays reviewable.
3. Run the local checks before pushing (see the Review Checklist below); the pre-commit hook (`.husky/pre-commit`) runs a subset of these automatically on staged files.
4. Open the pull request against `main` at https://github.com/flamingo-stack/openframe-oss-frontend/pulls.
5. CI runs `Openframe Test` (`.github/workflows/test.yml`), which builds and Trivy-scans a PR image of the web app when `apps/web` changes are detected and the `build` label is applied, and `🦩 flamingo Code Review`, which reviews the diff.
6. Ask for a review, or trigger one explicitly: commenting `@flamingo-review` on the PR asks for an incremental review of what changed since the last pass; `@flamingo-review full` re-reads the whole cumulative diff. Checking the checkbox in the bot's own summary comment does the same thing without typing a command.
7. Address findings, push updates, and merge once checks are green and the PR is approved.

### What Happens on Merge

Once a change lands on `main`, pushes (excluding changes under `docs/**` and `**.md`) trigger the code-graph rebuild and, separately, the `Openframe Release` workflow (`.github/workflows/release.yml`) builds and pushes the frontend image to `ghcr.io/flamingo-stack/openframe-oss-frontend/openframe-oss-frontend` (tagged `latest` on every push to `main`, plus a semantic version tag on an explicit release dispatch). Desktop and mobile artifacts are built the same way when their paths change or a release is dispatched manually. You do not need to do anything for this beyond merging a clean PR — it is useful context for understanding why `apps/desktop/**` changes are filtered out of the web release trigger.

### Required Checks

PRs that touch `apps/web` build a Docker image and run a Trivy vulnerability scan (`.github/workflows/test.yml`, job `Test Frontend`) — a fixable HIGH or CRITICAL finding fails the job. PRs that touch `apps/desktop/**` or `.github/steps/rust-setup` additionally exercise the desktop build path via the `changes` job's path filters in the same workflow.

## Commit Message Format

This repository does not enforce a machine-checked commit message format (for example, no Conventional Commits linter is configured in the CI workflows shown here). Write commit messages that are clear on their own:

- Use an imperative, present-tense summary line ("Fix device facet sort order", not "Fixed" or "Fixes").
- Keep the summary line short and specific to what changed, not why the whole PR exists if the PR has multiple commits.
- Use the body to explain *why*, not just *what* — the code review process and the `rules` enforced on this repository (see `OFFE-006`, `SSOT-001` below) specifically expect reasoning to be recorded where someone reading the code later will actually see it: inline comments for rule exceptions, and commit/PR descriptions for the broader intent.
- Reference the relevant app or module in the summary when useful (`devices:`, `chat:`, `cloud-tenant-management:`) to make `git log` skimmable across this monorepo's many app areas.
- Do not reference GitHub Issues — none are used in this project. If a change responds to a Slack discussion, summarize the relevant decision in the commit body instead of linking to a message that will scroll out of reach.

## Review Checklist

Before requesting review, and again before merging, verify:

### Local Checks

- [ ] `npm run lint` (or `npm run lint:ci` to match the CI gate exactly) passes with no new warnings introduced — CI runs with `--max-warnings 0`.
- [ ] `npm run format` passes, or run `npm run format:fix` to apply Prettier.
- [ ] `npm run type-check` passes.
- [ ] `npm run test` passes (Vitest plus the `node --test` suite for `src/lib/*.test.mjs` and `lint-rules/*.test.mjs`).
- [ ] `npm run lint:cycles` passes (no new import cycles).
- [ ] If the change touches loading states, `npm run check:loading` and `npm run check:loading-geometry` still pass.

The pre-commit hook (`.husky/pre-commit`) already enforces the Oxlint CI config, a Prettier check, and `tsc --noEmit` against staged files — if it blocks your commit locally, fix the reported issue rather than bypassing the hook.

### Code Review Content

- [ ] **Every lint exception is justified in the file.** Any `oxlint-disable` comment states a real reason, not just "the rule is in the way" (`OFFE-006`). No new path was added to an exclusion list in `apps/web/oxlint.config.mts`.
- [ ] **No duplicated source of truth.** A new constant, label, formatter, parser, or computation is not a second copy of something the core library or another module in this repo already owns (`SSOT-001`). If it is, import the existing one instead.
- [ ] **Every new import resolves.** An import added by the change resolves to a local file (through the `@/*` alias), a declared dependency, or a symbol published by another managed repository — never a phantom module (`IMPORT-001`).
- [ ] **Images go through the core lib.** No direct `next/image` usage; pictures are drawn with `SquareAvatar`, `EntityImage`, or the boxed `Image` from the embed shims, so they also work in the desktop and mobile shells.
- [ ] **Shell detection goes through `platform.ts`.** No direct reads of `window.Capacitor`, `window.__TAURI__`, `window.__TAURI_INTERNALS__`, or `window.__OPENFRAME_SHELL__`.
- [ ] **Unit size respected.** Files stay near 300 lines and functions/components near 150 where reasonably possible; components stay near 10 props and 3 own effects.
- [ ] **Accessibility.** New interactive UI considers focus handling, announced state, and contrast — not just what the `jsx-a11y` lint rules can catch mechanically.
- [ ] **No new files under `src/graphql/`.** GraphQL operations live alongside the components that read them.
- [ ] **Relay reads respect visit-key discipline** where `store-and-network` fetch policies are used.
- [ ] **Secrets and credentials are never hardcoded.** Configuration comes from environment variables documented in `../setup/environment.md`, never inline defaults.
- [ ] **The PR description explains intent**, not just mechanics — especially for changes that touch shared conventions, cross-shell (web/desktop/mobile) behavior, or anything that future contributors would otherwise have to reverse-engineer from the diff alone.

### Before Merging

- [ ] CI is green (`Openframe Test` for web/desktop changes, `🦩 flamingo Code Review`).
- [ ] Any Trivy findings on a changed `apps/web` image are resolved, not suppressed.
- [ ] The branch is up to date with `main` if the review took a while.

For environment setup needed to run these checks locally, see `../setup/environment.md` and `../setup/local-development.md`. For the broader architecture this code fits into, see `../architecture/README.md` and `../../reference/architecture/README.md`.
