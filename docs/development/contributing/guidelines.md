# Contributing Guidelines

OpenFrame OSS Frontend is the Next.js web client, Tauri desktop shell, and Capacitor mobile shell for the OpenFrame platform published by [flamingo-stack/openframe-oss-frontend](https://github.com/flamingo-stack/openframe-oss-frontend). It publishes the `openframe_console` cargo artifact (the desktop shell) and consumes two upstream repositories: `@flamingo-stack/openframe-frontend-core` (component library, ESLint presets, and shared primitives) from [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib), and `async_nats` from [NATS Rust Client](https://github.com/flamingo-stack/nats.rs). No downstream repository is currently recorded as consuming this one.

This document describes how to prepare, format, and submit a change so it lands cleanly. For environment setup, see `../setup/environment.md` and `../setup/local-development.md`. For how the codebase is organized, see `../architecture/README.md`.

> This project does not use GitHub Issues or GitHub Discussions. Discussion, proposals, and questions are handled on the OpenMSP Slack community (`https://www.openmsp.ai/`).

## Code Style and Conventions

### Linting and Formatting Stack

The web app (`apps/web`) has moved off Biome onto ESLint (flat config, `eslint.config.mjs`) plus Prettier (`prettier.config.mjs`), both sourced from the shared `@flamingo-stack/openframe-frontend-core/eslint-config` preset so that this repository, the core library, and the other Flamingo frontends share one rule set. `.vscode/extensions.json` recommends `esbenp.prettier-vscode` and `dbaeumer.vscode-eslint`, and explicitly marks `biomejs.biome` as an unwanted recommendation — do not re-enable it locally.

`apps/web/eslint.config.mjs` layers four pieces, in a load-bearing order documented at the top of the file:

1. `next` (from the shared preset) — the base rule set.
2. `relay` — Relay-specific rules (fragment colocation, hook arguments).
3. `tests` — Vitest-aware rules.
4. `prettierCompat` — always last, so it wins over any stylistic rule a future preset release might add.

Several `files:`-scoped blocks follow these four layers, each turning off one narrow rule for a named set of files with a comment explaining why (for example, `openframe-frontend/hydrate-from-browser-storage` for components that must read `localStorage`/`sessionStorage` after mount, or `openframe-frontend/contravariant-filter-fn` for the one intentional `any` in `src/lib/table-filters.ts`). This pattern — fix the finding, or carry it in a named, documented, files-scoped exception — is itself an enforced rule (`OFFE-006`): widening an existing exception to unrelated files, or turning a rule off globally, is a violation. If you hit a rule that genuinely does not apply to your file, add a new named block with a comment stating why, rather than disabling the rule elsewhere or adding an inline `eslint-disable` (inline disables are inert here: the shared config sets `noInlineConfig` and the linter reports each one as an error).

Two ESLint configs exist for different speeds:

- `eslint.config.mjs` — the fast pass with no type-aware rules. This is what the editor loads (`.vscode/settings.json` sets `eslint.useFlatConfig: true` and points `eslint.workingDirectories` at `apps/web`) and what `npm run lint` runs.
- `eslint.types.mjs` — the type-aware half, extending the fast pass. Run it before pushing with `npm run lint:types` (it needs an 8 GB heap, set via `NODE_OPTIONS=--max-old-space-size=8192` inside the script).

Other lint-adjacent scripts defined in `apps/web/package.json`:

```bash
npm run lint          # fast pass, cached, zero warnings allowed
npm run lint:fix       # fast pass with autofix
npm run lint:types     # type-aware pass (run before pushing)
npm run lint:cycles    # import-cycle check (eslint.cycles.mjs)
npm run lint:ci        # the exact set CI and the pre-commit hook enforce (eslint.ci.mjs)
npm run format         # prettier --check .
npm run format:fix     # prettier --write .
npm run type-check     # tsc --noEmit
```

`eslint.ci.mjs` is the fast pass minus `relay/unused-fields` — the one rule still carrying a backlog. Do not add further rules to that exclusion list; that itself is checked (`OFFE-006`).

### Formatting

Prettier settings come entirely from the shared preset (120 columns, single quotes, trailing commas, avoided arrow parens) so that switching formatting engines was not also a restyling, plus Tailwind class sorting added on top. `apps/web/prettier.config.mjs` re-exports the shared config unchanged — do not add repository-specific overrides there unless genuinely necessary.

`editor.formatOnSave` and `source.fixAll.eslint` are both configured in `.vscode/settings.json` so that formatting and lint autofixing happen together on save. Import ordering is handled by the `perfectionist/sort-imports` ESLint rule (fixed by `source.fixAll.eslint`), not by the editor's own "Organize Imports" action — do not enable `source.organizeImports`, since the TypeScript server's ordering disagrees with the rule.

### TypeScript Conventions

`apps/web/tsconfig.json` enables `strict` mode, targets ES6, and uses the `@/*` path alias mapped to `./src/*`. Keep new code consistent with strict-mode expectations (no implicit `any`, explicit handling of `null`/`undefined`).

### Architectural Conventions Enforced by Review

Several structural conventions are enforced beyond ESLint, by the organization's code review rules. Follow them when writing new code in this repository:

- **GraphQL data fetching goes through react-relay** (`OPENFRAM-002-2`). New fetches against `/api/graphql` use `useLazyLoadQuery`, `useFragment`, `usePaginationFragment`, or `useMutation` — run `npm run relay` and commit the generated artifacts. `@tanstack/react-query` is reserved for REST APIs and legacy GraphQL code not yet migrated. The one standing exception is the `/chat/graphql` domain (tickets, Mingo, AI settings), which talks to a service whose schema is not in `schema.graphql` and stays on raw POST through `apiClient` permanently.
- **Relay fragments are colocated** (`OPENFRAM-002-10`): a component declares its own fragment in its own file and reads it with `useFragment`; a table owns its query and pagination fragment. Shared row shapes are declared once as `@inline` fragments and read through a plain mapper function (`readInlineData`), never as a hand-written structural interface. No data layer (service classes, react-query hooks, hand-rolled `fetchQuery`/`commitMutation` wrappers) is introduced under Relay-owned code.
- **A shell bridge change moves both sides in one PR** (`OFFE-018`): a Tauri command or Capacitor plugin method added, renamed, or removed updates `apps/web/src/lib/native-shell.ts` together with the shell implementation (`apps/desktop/src-tauri/**` for desktop, the iOS/Android plugin sources for mobile) in the same pull request. A new Tauri command is also registered in `apps/desktop/src-tauri/build.rs` and, if the page calls it, added to the Tauri capabilities file.
- **No per-event React state updates on high-frequency gestures** (`WEBVIEW-003`): pointer/mouse/touch move, wheel, scroll, and drag handlers that affect layout write directly to the DOM (or a ref) during the gesture and commit to React state once, on gesture end (including `pointercancel`, `lostpointercapture`, and unmount mid-gesture).
- **Performance claims on render paths cite WebKit measurements** (`WEBVIEW-008`), not only Chrome — the desktop shell and iOS app both run on WKWebView, and regressions invisible in Chrome have shown up there before.
- **Shared-library development uses the local `999-SNAPSHOT` handshake** (`OFJAVA-036`) where applicable to this monorepo's Java pieces: no snapshot releases or version-bump commits as part of iterating against a local build of a shared library.

Before writing non-trivial code, check `../architecture/README.md` for the module you are touching, and consider calling for the active rule set on the files you plan to change if you are unsure whether a convention applies.

## Branch Naming and PR Process

### Branches

This repository does not enforce a single mandated branch-naming scheme in its workflows, but two prefixes carry special meaning to the automated pipelines and must not be reused for ordinary feature branches:

- `code-documentation/` — reserved for the documentation pipeline's own pull requests.
- `setup/` and `ai-fix/` — reserved for automation branches (installation and automated fixes).

Branches with no commits for 60 days are automatically deleted by the scheduled cleanup workflow (`.github/workflows/cleanup.yml`), excluding protected branches. Keep active work pushed regularly, or expect a stale branch to be removed.

### Opening a Pull Request

1. Branch from `main`.
2. Make your changes, following the code style conventions above.
3. Run the local checks before pushing (see the Review Checklist below) — the same checks the pre-commit hook and CI enforce will otherwise reject the push or the PR.
4. Open the pull request against `main` at `https://github.com/flamingo-stack/openframe-oss-frontend/pulls`.
5. CI runs `Openframe Test` (`.github/workflows/test.yml`), which builds and scans a Docker image for the web app when `apps/web`-relevant paths change, and `Flamingo Code Review`, which posts an automated review. On the first review request, check the box or comment `@flamingo-review` on the pull request to invite a pass; `@flamingo-review full` re-reviews the whole cumulative diff rather than just the incremental delta.
6. Address findings, push updates, and request a fresh review when ready.

### What CI Checks on a Pull Request

`.github/workflows/test.yml` runs a `changes` job using path filters, then:

- **Web changes** (anything outside `apps/desktop/**` and `apps/mobile/**`): builds a multi-arch (`linux/amd64,linux/arm64`) Docker image from `apps/web/Dockerfile`, scans it with Trivy, and — for pull request events — pushes a `pr-<number>` tagged image to `ghcr.io/flamingo-stack/openframe-oss-frontend/openframe-oss-frontend`. A fixable HIGH/CRITICAL finding from the scan fails the job.
- **Cleanup**: when a pull request closes, its `pr-<number>` images are deleted from the GitHub Container Registry.

Merges into `main` also trigger `.github/workflows/release.yml` on push (building the web image and, for desktop-path changes, the Tauri shells), but release creation itself (GitHub Releases, versioned artifacts) only runs on an explicit `workflow_dispatch`, not automatically from a push.

### Code Ownership

`.github/CODEOWNERS` assigns review responsibility:

- The whole repository defaults to `@flamingo-stack/frontend-engineers`, `@flamingo-stack/tech-leads`, and `@flamingo-stack/tech-heads-of`.
- `/apps/desktop/src-tauri/` additionally routes to `@flamingo-stack/client-engineers`.
- `/.github/CODEOWNERS` itself is owned by `@flamingo-stack/devops-engineers`.

Because CODEOWNERS uses last-match-wins, more specific paths are listed below broader ones in that file — keep that ordering if you ever need to extend it.

## Commit Message Format

There is no commit-lint tool wired into this repository's hooks or CI, so no single enforced template is checked mechanically on every commit. Write commit messages that:

- State what changed and, where it is not obvious, why — several source files in this repository (for example `apps/web/src/lib/relay/environment.ts` and `apps/web/eslint.config.mjs`) model this well: a short summary line followed by a comment-style explanation of the trade-off being made.
- Reference the relevant module or area at the start of the subject line when it helps reviewers orient quickly (for example, a change to the dashboard customer overview hook should mention "dashboard" or "customers-overview" rather than only "fix bug").
- Avoid bundling unrelated changes — the pre-commit hook described below already blocks a commit containing files with partially staged (staged-plus-unstaged) edits, which naturally encourages atomic, reviewable commits.
- Keep history readable for `git log` and for the CODEOWNERS-based review assignment — a clear subject line lets a reviewer judge relevance before opening the diff.

Since this project tracks discussion on Slack rather than GitHub Issues, there are no issue numbers to reference in commit messages; if a change responds to a Slack conversation, summarizing the decision in the commit body is more useful than a dangling reference.

## Review Checklist

### Before You Push: the Pre-Commit Hook

`.husky/pre-commit` runs automatically on every commit (installed via the `prepare` script in `apps/web/package.json`, which runs `husky` from the repository root). It operates only on staged `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, and `.cjs` files under `apps/web`, and performs, in order:

1. **Partial-staging guard** — refuses the commit if any staged file also has further *unstaged* edits, since the checks below read the working tree and must validate exactly what will be committed. Stage the rest (`git add <file>`) or commit the files separately.
2. **ESLint** — `npx eslint --config eslint.ci.mjs --no-warn-ignored --max-warnings 0` over the staged files. This is deliberately the same config CI blocks on (minus the `relay/unused-fields` backlog rule), so the hook and the PR gate can never disagree.
3. **Prettier** — `npx prettier --check --ignore-unknown` over the staged files.
4. **TypeScript** — `npx tsc --noEmit --pretty false`, filtered down to diagnostics anchored in the staged files, so pre-existing errors elsewhere in the tree do not block an unrelated commit.

A commit is rejected if any of these fail. Fix the reported issues (or run `npm run lint:fix` / `npm run format:fix` first) rather than bypassing the hook.

### Manual Checklist Before Opening a Pull Request

Run these from `apps/web` before pushing:

```bash
npm run lint        # fast ESLint pass
npm run lint:types  # type-aware ESLint pass (needs the larger heap)
npm run format      # Prettier check
npm run type-check  # tsc --noEmit
npm run test         # vitest run + node:test suite (npm run test:node)
```

Additional scripts worth running depending on what changed:

- `npm run lint:cycles` — checks for import cycles, if you touched module boundaries.
- `npm run check:loading` — verifies page skeleton conventions, if you added or changed a route's loading state.
- `npm run relay` — regenerates Relay artifacts after changing any GraphQL fragment, query, or mutation; commit the regenerated files alongside your change.
- `npm run css:budget:check` — checks the Tailwind CSS output budget, if you added significant new styling.

### Reviewer Checklist

When reviewing a pull request against this repository, check for:

- **Lint and type cleanliness.** The CI image build does not itself run ESLint/TypeScript checks (those are enforced via the pre-commit hook and the `Flamingo Code Review` workflow), so a reviewer should confirm the PR author ran the checks above, especially `lint:types`, which the fast pass and the editor do not cover.
- **Relay colocation.** New GraphQL reads use `react-relay` hooks and colocate their fragment with the component that reads it, per `OPENFRAM-002-2` and `OPENFRAM-002-10` above, with the `/chat/graphql` domain being the one standing exception.
- **ESLint exceptions are justified in `eslint.config.mjs`.** Any new `files:`-scoped rule override carries a comment explaining why, rather than silencing a rule globally or widening an existing block (`OFFE-006`).
- **Shell bridge changes are complete.** A new or changed Tauri command or Capacitor plugin method updates `native-shell.ts`, the shell implementation, and (for Tauri) `build.rs` and the capabilities file together (`OFFE-018`).
- **High-frequency gesture handlers avoid per-event `setState`.** Resize handles, sliders, and drag previews write to the DOM during the gesture and commit to React state once, on release (`WEBVIEW-003`).
- **Performance claims cite WebKit, not Chrome alone**, for any change to a render-heavy surface (`WEBVIEW-008`).
- **CODEOWNERS routing.** Confirm the PR's reviewers include the owning team for the paths touched — all of `frontend-engineers`, `tech-leads`, and `tech-heads-of` by default, plus `client-engineers` for anything under `apps/desktop/src-tauri/`.
- **Commit hygiene.** Changes are scoped and messages describe intent, per the Commit Message Format section above.
- **No reintroduction of Biome.** `.vscode/extensions.json` marks `biomejs.biome` as unwanted; a PR should not reintroduce Biome configuration or dependencies.
- **Docker/image impact.** If the change affects `apps/web/Dockerfile` or build-time dependencies, confirm the Trivy scan in `Openframe Test` passes without a fixable HIGH/CRITICAL finding.

### After Merge

Once merged to `main`, `.github/workflows/release.yml` runs automatically on push for the affected app (web and/or desktop, based on changed paths), building images and shell artifacts ahead of an eventual versioned release, which itself still requires an explicit `workflow_dispatch` to publish.

For environment and tooling setup needed to run any of the commands above, see `../setup/environment.md` and `../setup/local-development.md`. For the broader module layout referenced by the architectural conventions in this document, see `../architecture/README.md`.
