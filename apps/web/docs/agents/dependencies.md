# Dependencies and the core library

> Moved verbatim from `apps/web/CLAUDE.md`; not loaded automatically. Paths and commands are relative to
> `apps/web/`. A rule here that also has a short form in `apps/web/CLAUDE.md` ("Rules every change follows")
> changes together with it.
>
> Sections: "Dependency Versions Are Pinned", "Core Library is External".

### Dependency Versions Are Pinned

`package.json` carries **exact versions — no `^` or `~`** — and `.npmrc` sets `save-exact=true`, so
`npm install <pkg>` keeps it that way. `package-lock.json` already froze what CI and the Docker build
install (`npm ci`); the exact pins make `package.json` say the same thing, so an `npm install` or
`npm update` on a laptop cannot move a version no PR asked for. The Dockerfile base image is pinned
to a full version tag for the same reason.

- **To bump:** change the version, run `npm install`, and check the Trivy rows of the pull request's
  `Flamingo Code Review / tests and checks` check: Trivy over `package-lock.json` and the Dockerfile's
  base images, reporting any HIGH/CRITICAL that has a fix. With the `build` label, the `Test Frontend` job
  scans the image the change builds and fails on such a finding.
- **A transitive finding** is fixed with `npm update <pkg>` when the parent's range allows the
  patched version, and with `overrides` only when it does not.
- **`overrides` → `next-runtime-env`:** the package declares `next@^14` and `react@^18` as hard
  dependencies (still true in 3.3.0), which installed a second Next 14 + React 18 tree — 16 packages,
  and the source of most scanner findings. The override points it at this app's own `next` and `react`.
- **An override does not reach a subtree the lockfile already holds.** Delete that package's entries
  from `package-lock.json` (not the whole file — that re-resolves everything), then `npm install`.

### Core Library is External

`@flamingo-stack/openframe-frontend-core` is **NOT part of OpenFrame** — it is a **separate, external library** shared across the Flamingo Stack.

**Key Facts:**
- **Source repo**: `openframe-oss-lib/openframe-frontend-core/`
- **Ownership**: Shared across Flamingo Stack projects (OpenFrame, OpenMSP, Flamingo, TMCG, hubs, openframe-chat)
- **Normal state**: pinned in `package.json` to a **pkg.pr.new** build of the lib (`"@flamingo-stack/openframe-frontend-core": "https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@<version>"`); the npm registry's `latest` lags behind that pin
- **Local lib development**: link via **yalc** — `npm run core:link` here, and in the lib repo `npm run build && yalc push` after every change (consumers see `dist/`, not `src/`)
- **Updates**: Changes affect ALL Flamingo Stack projects

**yalc Workflow:**
```bash
# In openframe-frontend-core repo (after each change):
npm run build && yalc push

# In openframe-frontend (once, to link):
npm run core:link   # = yalc add @flamingo-stack/openframe-frontend-core
npm install
npm run core:unlink # when done — restore the pinned version
```

**NEVER:**
- Treat core library as part of the OpenFrame codebase
- Make breaking changes without coordinating across projects
- Import from `@flamingo/ui-kit` (old name — does not exist)
