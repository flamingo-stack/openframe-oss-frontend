# ESLint and Prettier

> Moved verbatim from `apps/web/CLAUDE.md`; not loaded automatically. Paths and commands are relative to
> `apps/web/`. A rule here that also has a short form in `apps/web/CLAUDE.md` ("Rules every change follows")
> changes together with it.
>
> Sections: "Code Quality: ESLint + Prettier".

### Code Quality: ESLint + Prettier

Biome was removed on 2026-09-01. **ESLint owns the rules, Prettier owns the formatting**.
The base of both is the shared config shipped inside the core library, the same one the library and every
other Flamingo frontend loads; this repo adds its own rules in `eslint.config.mjs` and `eslint-rules/`.

```
eslint.config.mjs   next + relay + tests + prettier-compat + this repo's rules  ← the fast pass, what the editor loads
eslint-rules/       repo-local rules, registered under the `openframe/` prefix
eslint.ci.mjs       − relay/unused-fields                   ← npm run lint:ci, the pre-commit gate
eslint.types.mjs    + type-checked                          ← npm run lint:types
prettier.config.mjs the shared preset, re-exported unchanged
```

Rules are documented in `node_modules/@flamingo-stack/openframe-frontend-core/eslint-config/README.md`.
The parts that change how you write code here:

- **No inline suppressions.** `noInlineConfig` is on: an `// eslint-disable-next-line` comment does
  nothing and is itself reported as an error. A finding is fixed, or it is carried by a **named,
  `files:`-scoped block in `eslint.config.mjs` that states its reason** — reviewable, unlike a
  comment buried in a diff.
- **Both severities fail.** The shared config reports at `error`, fixable or not; this repo's structure rules
  (file and function size, component shape, conventions) report at `warn`, and `npm run lint` runs with
  `--max-warnings 0`.
- **Import order is an ESLint rule** (`perfectionist/sort-imports`), not a formatter concern — one
  save-time actor, no fight with Prettier. Do not add VS Code's `source.organizeImports`.
- **Prettier settings reproduce the old Biome formatter** (2-space, 120 cols, single quotes,
  trailing commas, semicolons, avoided arrow parens) and add Tailwind class sorting on top.
- **A `store-and-network` read takes its boundary's key** (`openframe/relay-visit-key`): `docs/agents/relay.md`, "A key
  per visit".
- **Type-aware rules are a separate pass.** `npm run lint:types` (floating promises, the unsafe-`any`
  family, misused await) needs a TypeScript program and an 8 GB heap, so the editor does not run it.

Two rules the shared config deliberately omits, and this repo does not add back: `no-console` (the
frontends use it as a logging channel) and `@typescript-eslint/naming-convention` (Biome's
`useNamingConvention` equivalent, never actually enforced).

**Backlogs:** `relay/unused-fields`, and the per-file lists in `eslint-rules/backlog.mjs`, which only shrink: a file
leaves when it is fixed, and none is added.

`relay/unused-fields` cannot be cleared mechanically — each finding is a
decision about whether a query should stop selecting a field or a consumer should start reading it
through a fragment.

**The pre-commit hook runs `eslint.ci.mjs`** (`npm run lint:ci`), the fast pass with
`relay/unused-fields` turned off, so it does not refuse a change over a field somebody else
over-fetched. The rule stays ON in
`eslint.config.mjs`, which is what the editor loads, so you still see it in the file you are in.
Delete `eslint.ci.mjs` and point the hook at `npm run lint` once the count reaches zero.

**Circular imports are not an ESLint pass here.** `npm run lint:cycles` (`scripts/check-import-cycles.mjs`) reads the
import graph of `src/` in about a second and runs at the start of `lint:ci`. The shared config's `import/no-cycle` layer
asks the same question in many minutes, so nobody ran it and a cycle got in.

There is no suppressions file: what is not fixed is carried by a named `files:`-scoped block that states its
reason, or by a list in `eslint-rules/backlog.mjs`.

**Run manually:**
```bash
npm run lint         # fast pass — everything, including the backlog rule
npm run lint:ci      # what the pre-commit hook runs
npm run lint:fix     # autofix
npm run format:fix   # Prettier
```
