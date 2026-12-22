# ESLint and Prettier

> Moved verbatim from `apps/web/CLAUDE.md`; not loaded automatically. Paths and commands are relative to
> `apps/web/`. A rule here that also has a short form in `apps/web/CLAUDE.md` ("Rules every change follows")
> changes together with it.
>
> Sections: "Code Quality: ESLint + Prettier".

### Code Quality: ESLint + Prettier

Biome was removed on 2026-09-01. **ESLint owns the rules, Prettier owns the formatting**, and
neither rule set lives in this repo: both come from the shared config shipped inside the core
library, the same one the library and every other Flamingo frontend loads.

```
eslint.config.mjs   next + relay + tests + prettier-compat  ← the fast pass, what the editor loads
eslint-rules/       repo-local rules, registered under the `openframe/` prefix
eslint.ci.mjs       − relay/unused-fields                   ← npm run lint:ci, the PR gate
eslint.types.mjs    + type-checked                          ← npm run lint:types
prettier.config.mjs the shared preset, re-exported unchanged
```

Rules are documented in `node_modules/@flamingo-stack/openframe-frontend-core/eslint-config/README.md`.
The parts that change how you write code here:

- **No inline suppressions.** `noInlineConfig` is on: an `// eslint-disable-next-line` comment does
  nothing and is itself reported as an error. A finding is fixed, or it is carried by a **named,
  `files:`-scoped block in `eslint.config.mjs` that states its reason** — reviewable, unlike a
  comment buried in a diff.
- **Severity means autofixable.** `error` is what `eslint --fix` and the editor's
  `source.fixAll.eslint` clear. `warn` is what a human has to decide, so `npm run lint` runs with
  `--max-warnings 0`.
- **Import order is an ESLint rule** (`perfectionist/sort-imports`), not a formatter concern — one
  save-time actor, no fight with Prettier. Do not add VS Code's `source.organizeImports`.
- **Prettier settings reproduce the old Biome formatter** (2-space, 120 cols, single quotes,
  trailing commas, semicolons, avoided arrow parens) and add Tailwind class sorting on top.
- **Type-aware rules are a separate pass.** `npm run lint:types` (floating promises, the unsafe-`any`
  family, misused await) needs a TypeScript program and an 8 GB heap, so the editor does not run it.

Two rules the shared config deliberately omits, and this repo does not add back: `no-console` (the
frontends use it as a logging channel) and `@typescript-eslint/naming-convention` (Biome's
`useNamingConvention` equivalent, never actually enforced).

**The one remaining backlog: `relay/unused-fields` (541).** Everything else is at zero.

The migration surfaced ~1 130 errors, because the old `eslint.config.mjs` declared no `files:`
patterns, matched no `.ts`/`.tsx` file at all, and `npm run lint` therefore linted **nothing**. All
of them are now fixed except this rule, which cannot be cleared mechanically — each finding is a
decision about whether a query should stop selecting a field or a consumer should start reading it
through a fragment.

**CI and the pre-commit hook both run `eslint.ci.mjs`** (`npm run lint:ci`;
`.github/workflows/test.yml`, job `Lint`) — the fast pass with `relay/unused-fields` turned off, so
neither gate refuses a change over a field somebody else over-fetched. The rule stays ON in
`eslint.config.mjs`, which is what the editor loads, so you still see it in the file you are in.
Delete `eslint.ci.mjs` and point both at `npm run lint` once the count reaches zero.

**Circular imports are not an ESLint pass here.** `npm run lint:cycles` (`scripts/check-import-cycles.mjs`) reads the
import graph of `src/` in about a second and runs at the start of `lint:ci`. The shared config's `import/no-cycle` layer
asks the same question in many minutes, so nobody ran it and a cycle got in.

There is no suppressions file anywhere, so no count can drift back up: what is not fixed is carried
by a named `files:`-scoped block that states its reason.

**Run manually:**
```bash
npm run lint         # fast pass — everything, including the backlog rule
npm run lint:ci      # what CI blocks on
npm run lint:fix     # autofix
npm run format:fix   # Prettier
```
