# Oxlint and Prettier

> Moved verbatim from `apps/web/CLAUDE.md`; not loaded automatically. Paths and commands are relative to
> `apps/web/`. A rule here that also has a short form in `apps/web/CLAUDE.md` ("Rules every change follows")
> changes together with it.
>
> Sections: "Code Quality: Oxlint + Prettier".

### Code Quality: Oxlint + Prettier

Biome was removed on 2026-09-01. **Oxlint owns the rules, Prettier owns the formatting**
(ESLint until 2026-12-31: the same rules took 57 seconds and 2 GB, and the type-aware ones 87 seconds and 6.5 GB).
The base of both is the shared config shipped inside the core library, the same one the library and every
other Flamingo frontend loads; this repo adds its own rules in `oxlint.config.mts` and `lint-rules/`.

```
oxlint.config.mts   next + relay + tests + this repo's rules  ← npm run lint, what the editor loads
lint-rules/         repo-local rules, registered under the `openframe/` prefix
oxlint.ci.mts       − relay/unused-fields                     ← npm run lint:ci, the pre-commit gate
oxlint.types.mts    + type-checked                            ← npm run lint:types
prettier.config.mjs the shared preset, re-exported unchanged
```

Rules are documented in `node_modules/@flamingo-stack/openframe-frontend-core/oxlint-config/README.md`.
The parts that change how you write code here:

- **No inline suppressions.** An `eslint-disable` or `oxlint-disable` comment is itself
  an error (`flamingo/no-inline-disable`). A finding is fixed, or it is carried by a **named,
  `files:`-scoped block in `oxlint.config.mts` that states its reason** — reviewable, unlike a
  comment buried in a diff.
- **Both severities fail.** The shared config reports at `error`, fixable or not; this repo's structure rules
  (file and function size, component shape, conventions) report at `warn`, and the config
  sets `maxWarnings: 0`.
- **Import order is a lint rule** (`perfectionist/sort-imports`), not a formatter concern — one
  save-time actor, no fight with Prettier. Do not add VS Code's `source.organizeImports`.
- **Prettier settings reproduce the old Biome formatter** (2-space, 120 cols, single quotes,
  trailing commas, semicolons, avoided arrow parens) and add Tailwind class sorting on top.
- **A `store-and-network` read takes its boundary's key** (`openframe/relay-visit-key`): `docs/agents/relay.md`, "A key
  per visit".
- **Type-aware rules are a separate pass.** `npm run lint:types` (floating promises, the unsafe-`any`
  family, misused await) still has a backlog, so the editor and the gate do not run it. It takes seconds.

Two rules the shared config deliberately omits, and this repo does not add back: `no-console` (the
frontends use it as a logging channel) and `typescript/naming-convention` (Biome's
`useNamingConvention` equivalent, never actually enforced).

**Backlogs:** `relay/unused-fields`, and the per-file lists in `lint-rules/backlog.mjs`, which only shrink: a file
leaves when it is fixed, and none is added.

`relay/unused-fields` cannot be cleared mechanically — each finding is a
decision about whether a query should stop selecting a field or a consumer should start reading it
through a fragment.

**The pre-commit hook runs `oxlint.ci.mts`** (`npm run lint:ci`), `npm run lint` with
`relay/unused-fields` turned off, so it does not refuse a change over a field somebody else
over-fetched. The rule stays ON in
`oxlint.config.mts`, which is what the editor loads, so you still see it in the file you are in.
Delete `oxlint.ci.mts` and point the hook at `npm run lint` once the count reaches zero.

**Circular imports are not a lint rule here.** `npm run lint:cycles` (`scripts/check-import-cycles.mjs`) reads the
import graph of `src/` in about a second and runs at the start of `lint:ci`.

**No list of paths to keep up.** Lint reads what git does not ignore and the typed rules what `tsconfig.json` includes, so a
new generated folder goes into `.gitignore` and nowhere else. A block or backlog list that names a file which was moved or
deleted stops the lint and says which.

There is no suppressions file: what is not fixed is carried by a named `files:`-scoped block that states its
reason, or by a list in `lint-rules/backlog.mjs`.

**Run manually:**
```bash
npm run lint         # everything, including the backlog rule
npm run lint:ci      # what the pre-commit hook runs
npm run lint:fix     # autofix
npm run format:fix   # Prettier
```
