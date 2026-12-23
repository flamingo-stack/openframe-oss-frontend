# GraphQL with react-relay

> Moved verbatim from `apps/web/CLAUDE.md`; not loaded automatically. Paths and commands are relative to
> `apps/web/`. A rule here that also has a short form in `apps/web/CLAUDE.md` ("Rules every change follows")
> changes together with it.
>
> Sections: "GraphQL with react-relay (preferred)".

### GraphQL with react-relay (preferred)

**Setup:**
- Schema: `schema.graphql` (repo root of the frontend service)
- Config: `relay.config.json`; generated artifacts in `src/__generated__/`
- Environment/provider: `src/lib/relay/` (singleton, cookie auth + 401 refresh, mounted in root layout above all other providers)
- Run `npm run relay` after adding/changing any `graphql\`...\`` tag (`npm run build` also runs it)
- Operation names MUST be prefixed with the camelCased file name (e.g. `unread-counts-relay.ts` → `unreadCountsRelayQuery`)
- **Custom scalars are typed through `customScalarTypes` in `relay.config.json` and owned by `src/lib/graphql-scalars.ts`.** `Instant` and `Date` are branded strings (`Instant`, `LocalDate`), `Long` is `number`, `JSON` is `unknown`; `requireCustomScalarTypes` makes a new scalar without a mapping a compile error. Read an `Instant` through `parseInstant` / the `format-date` formatters (Java prints up to nine fraction digits; `Date` reads three), a `Date` through `parseLocalDate` (a local day; `new Date('yyyy-MM-dd')` would put it at UTC midnight), and build an `Instant` through `toInstant(date)` / `asInstant(string)` — never `new Date(x).toISOString()` into a variable, never `String(x)` out of a fragment. A hand-written type that mirrors a wire field carries the scalar type, not `string` or `unknown`.
- **Enum types come from `@/generated/schema-enums`, NEVER from a query's Relay artifact.** `src/generated/schema-enums.ts` is generated from `schema.graphql` by `npm run generate-enums` (Prisma-style: the same name is both a `const` value and a `type`, so `ScriptShell.CMD` and `const s: ScriptShell` both work). Do NOT `import type { ScriptShell } from '@/__generated__/<someQuery>.graphql'` — relay-compiler owns `src/__generated__/`, re-emits per-operation copies, and prunes them, so those imports are unstable. Refresh the SDL with `npm run fetch-schema`, then `npm run generate-enums`.

**`src/graphql/` is frozen, and we are removing it.** Never add a file there: `openframe/no-graphql-folder` refuses one, and its `LEGACY_GRAPHQL_FOLDER` backlog (`eslint-rules/backlog.mjs`) only shrinks. A query lives in the
component that runs it, a fragment beside the component or `@inline` reader that reads it, a mutation
in the hook that owns the action (Checks: `monitoring/checks/utils/check-transform.ts`,
`components/check-page-view.tsx`, `hooks/use-check-mutations.ts`). An operation you touch in
`src/graphql/` moves to its reader in the same change. Why: `relay/unused-fields` judges each file on
its own, so an operation parked away from its reader hides over-fetching. Check with the full
`npx eslint <dir>`: `lint:ci` drops that rule, and `src/graphql/**` is exempt from
`relay/must-colocate-fragment-spreads`.

**Reference implementations** (notifications domain, fully on Relay; its operations still sit in the old `src/graphql/` layout):
- `src/graphql/notifications/` — query/fragment/mutation definitions, connection updaters via `ConnectionHandler`
- `src/app/components/notifications/notifications-data-provider.tsx` — `useLazyLoadQuery`, `usePaginationFragment`, `commitLocalUpdate` for NATS live updates
- `src/graphql/notifications/unread-counts-relay.ts` — small query + `fetchQuery` store refresh pattern

**Patterns:**
```typescript
import { graphql, useLazyLoadQuery, useMutation } from 'react-relay';
import type { myFileNameQuery as MyFileNameQueryType } from '@/__generated__/myFileNameQuery.graphql';

export const myFileNameQuery = graphql`
  query myFileNameQuery($first: Int!) {
    notifications(first: $first) { ... }
  }
`;

// In a component. useLazyLoadQuery suspends: wrap ONLY this component in the lib's LoadingSuspense (the one
// boundary: `live` keeps plain controls usable through the wait, `gated` holds the query behind a page gate), never a
// raw <Suspense> and never the whole page. The rules are the lib engine's header (RAW_SUSPENSE, PAGE_BOUNDARY),
// checked by `npm run check:loading`. The component owns its boundary: it returns the LoadingSuspense with its reader in the
// same file, and a parent never wraps it (BOUNDARY_OWNER).
//
// `store-and-network` also takes the key of the ContentErrorBoundary around it ("A key per visit" below).
const retryKey = useRetryKey();
const data = useLazyLoadQuery<MyFileNameQueryType>(
  myFileNameQuery,
  { first: 30 },
  { fetchPolicy: 'store-and-network', fetchKey: retryKey },
);
```
- Prefer fragments + `usePaginationFragment` for connections; use `@connection` + `ConnectionHandler` updaters to keep lists consistent after mutations
- Mutations: `useMutation` with `optimisticUpdater`/`updater`; toast feedback via `useToast` in `onError` stays mandatory
- To refresh store data imperatively: `fetchQuery(environment, query, vars, { fetchPolicy: 'network-only' }).subscribe({})` — all subscribed components re-render from the store

**A key per visit.** In react-relay 20.1.1 a `store-and-network` read that answers after its reader unmounted puts its
cache entry back with nothing holding the data. The next visit with the same query, variables and `fetchKey` takes that
entry and sends nothing: old rows, the late failure or, a few pages later, `undefined` where the data was (the fix,
https://github.com/facebook/relay/pull/5317, is not released). So every such read has a key that is new on each visit:

```tsx
export function Things() {
  return (
    <ContentErrorBoundary label="Things" message="Couldn't load the things.">
      <ThingsBody />
    </ContentErrorBoundary>
  );
}

function ThingsBody() {
  return (
    <LoadingSuspense live label="Loading things">
      <ThingsReader />
    </LoadingSuspense>
  );
}
// in the reader: fetchKey: useRetryKey(), or `${retryKey}:${revision}` beside another key
```

- `ContentErrorBoundary` publishes the key: new on every mount and every Retry. It goes outside the `LoadingSuspense`,
  in a component of its own (BOUNDARY_OWNER).
- **It has to mount and unmount with the reader.** A boundary that stays while its reader goes (one around a tab bar, a
  modal kept mounted, a list that swaps readers by filter) keeps its key, and the bug: put it around the part that
  leaves, or give it the `key` that part changes by.
- Join keys, never add them: `1 + 2` and `2 + 1` are one key.
- A read whose failure is nothing to show passes `fallback={drawNothing}`; one whose failed state belongs to a boundary
  above passes `fallback={rethrow}`.
- `openframe/relay-visit-key` reports a `store-and-network` read without the key, and `useRetryKey()` says in the
  development console when no boundary is above it. Neither sees a boundary that outlives its reader.

**Shared row shapes → `@inline` fragments, NEVER a hand-written node type.** When several
operations feed the same mapper/table, do not describe the node with a structural interface
(`interface MachineLike { readonly id: string; readonly hostname?: string | null; … }`). Such a
type has to make every field optional to fit all callers, so an operation that forgets a field
renders an empty column instead of failing to compile. Declare the selection once as an
`@inline` fragment, spread it in every operation, and read it in the plain function:

```typescript
// <module>/utils/<thing>-transform.ts: the fragment beside the function that reads it
export const executionFieldsFragment = graphql`
  fragment executionFields_execution on ScriptExecution @inline { id status source … }
`;

// the mapper — a function, not a component, which is exactly what @inline is for
export function toUiExecution(ref: executionFields_execution$key): UiExecution {
  const node = readInlineData(executionFieldsFragment, ref);
  …
}
```

- **Lists that can afford different selections → compose a ladder**, each fragment spreading
  the one below (`deviceRowFields` ⊂ `deviceSelectorFields` ⊂ `deviceFields`), with one mapper
  per step building on the step below it. A list spreads the step it can pay for — e.g.
  `assignedDevices` resolves per machine and has timed out on test-dev, so the schedule tab
  stops at the row step — and gets a mapper typed to exactly that step. `@inline` does accept
  `@argumentDefinitions` + `@include(if:)`, but a conditional field lands in `$data` as
  `field?:`, i.e. back to "everything optional" — that is why the ladder is separate fragments.
- **A field only some lists want** (e.g. `scriptName` on the schedule execution lists) stays
  OUT of the shared fragment: those operations select it beside the spread and pass it to the
  mapper explicitly, so "not selected" stays distinguishable from "null".
- **Never split one field across two steps.** `tags { id key }` low and `tags { color }` high
  land in two different `$data` types with nothing to join the halves on. Select a field whole,
  at one step. (Different *sub-fields of a linked record* are fine — the row step reads
  `organization { name }`, the step above reads `organization { contactInformation { … } }`.)
- **Non-Relay callers** (legacy raw-POST paths) have no fragment reference: give them
  `Omit<someFragment$data, ' $fragmentType'>` plus a mapper taking that data, so they are
  type-checked against the generated shape instead of casting through `unknown`.
- Reference: `monitoring/checks/utils/check-transform.ts` (fragments beside their readers). The
  older ladders still sit in `src/graphql/` (`devices/device-{row,selector,}-fields.ts` +
  `devices/utils/device-transform.ts`, `scripts/execution-fields.ts`,
  `notifications/notification-fields.ts`) until they move.

**Backticks end a `graphql` template literal.** Never write a backticked word inside a GraphQL
`#` comment — the template closes there and relay-compiler reports a bogus syntax error at 1:1.
