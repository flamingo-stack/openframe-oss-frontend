# OpenFrame Frontend - Claude Development Guide

**Next.js 16 + React 19 + TypeScript 5.9 + @flamingo-stack/openframe-frontend-core (a pkg.pr.new build pinned in `package.json`)**

> Comprehensive instructions for Claude when working with the OpenFrame Frontend service.
> Lives in `apps/web/` of the monorepo (layout: root `CLAUDE.md`). Every path and command in this
> file is relative to `apps/web/`.

This file is the always-loaded core: the rules nearly every change needs, stated briefly. The detail
of each topic, with its reasons, lives in `docs/agents/` and is read on demand: the "Topic docs"
table says which file to read before you touch what.

## Core Principles

**Requirements:**
1. UI components come from `@flamingo-stack/openframe-frontend-core`; never create custom UI primitives
2. Styling uses ODS design tokens (no hardcoded colors)
3. Follow WCAG 2.1 AA accessibility standards
4. Use `react-hook-form` + `zod` for forms; use `useToast` for all API feedback
5. Use `react-relay` for GraphQL data fetching wherever possible — the codebase is gradually migrating to Relay. Use `@tanstack/react-query` for REST APIs and for legacy GraphQL code that has not been migrated yet. Don't introduce new raw-POST GraphQL calls.

## Topic docs (read the file before you change, review or explain code in its area)

| Touching | Read first |
|----------|------------|
| Mingo, its chat dock and column, approvals, onboarding v2, the SaaS shell (`(app)/mingo/`, `components/mingo-shell/`, `components/manhattan-shell/`, `(app)/approvals/`, `components/approvals/`, `app-layout.tsx`) | `docs/agents/mingo-shell.md` |
| Anything that differs per shell, any payment surface (`lib/platform.ts`, `lib/native-shell.ts`, `lib/billing-visibility.ts`, `settings/billing-usage/`, `checkout/`, `components/subscription-lock/`, `data-shell` CSS) | `docs/agents/native-shells.md` |
| A query, fragment or mutation against `/api/graphql`, a row mapper, a custom scalar, a schema enum | `docs/agents/relay.md` |
| A new request of any kind, REST, `/chat/graphql`, polling, gateway headers, 426/410/401 handling, `SubscriptionGuard`, toasts | `docs/agents/data-fetching.md` |
| Memoization, `'use no memo'`, react-hook-form files, a hook wrapping a third-party hook | `docs/agents/react.md` |
| Oxlint or Prettier config, a lint finding that cannot be fixed in place | `docs/agents/lint.md` |
| An avatar, a logo, any picture, an image URL from the backend | `docs/agents/images-and-avatars.md` |
| The devices list and panel, `DeviceSelector`, logs, policies, software actions, cloud tenants | `docs/agents/product-screens.md` |
| Core-lib imports, the server/client boundary, a page embedded in a tab, progress bars | `docs/agents/ui-components.md` |
| A form, a zustand store, a table's URL params | `docs/agents/forms-and-state.md` |
| A dependency bump, `overrides`, linking the core lib with yalc | `docs/agents/dependencies.md` |
| Device details, the Fleet / MeshCentral merge | `docs/agents/fleet-mdm.md` |
| Where a module, route or provider lives; the root layout; backend endpoints; `apiClient` | `docs/agents/architecture.md` |
| Local setup, env vars, build and deploy, troubleshooting | `docs/agents/setup.md` |
| Adding or renaming a route, a `?tab=`, a query param or an overlay param | `src/lib/ROUTES.md`, then `docs/agents/breadcrumbs.md` for a page |
| Breadcrumbs (a page has no back button), adding or moving a page (`components/manhattan-shell/page-crumbs.ts`, `components/shared/customer-origin.ts`), leaving a page (Cancel, a save, a delete) | `docs/agents/breadcrumbs.md` |
| Writing or changing classes and styles, Figma to code, z-index | `node_modules/@flamingo-stack/openframe-frontend-core/src/ODS_TOKEN_RULES.md` (after `npm install`) |

Each file opens with the headings it holds. A section a comment cites by name ("CLAUDE.md, Images and
Avatars") is under that heading in one of them.

## Setup & Commands

### All Commands
| Command | Purpose |
|---------|----------|
| `npm run dev` | Dev server (port 3000, `PORT` env to override) |
| `npm run build` | Production build (`generate-enums` + `relay-compiler` + `next-styles build`; standalone output in `dist/`) |
| `npm run build:export` | Static-export build (`OPENFRAME_BUILD_TARGET=export`) — SPA bundle for Capacitor/Tauri native shells |
| `npm run build:local` | Production build with webpack |
| `npm run start` | `next start`; Next warns that it does not support the standalone output, so use `start:standalone` |
| `npm run start:standalone` | Serve the standalone build (`dist/standalone/server-entry.js`) |
| `npm run type-check` | TypeScript validation (`tsc --noEmit`) |
| `npm test` | Vitest plus the `node --test` suites |
| `npm run check:loading` | Checks the loading-state rules (page skeletons, Suspense boundaries) |
| `npm run css:budget:check` | Fails when the page stylesheet is over its brotli budget |
| `npm run relay` | Relay compiler — regenerates `src/__generated__/` artifacts |
| `npm run relay:watch` | Relay compiler in watch mode |
| `npm run fetch-schema` | Pull `schema.graphql` from a backend via introspection (`-- --endpoint <url> --token <JWT>`) |
| `npm run generate-enums` | Regenerate `src/generated/schema-enums.ts` (enum const+type) from `schema.graphql` |
| `npm run lint` | Oxlint (`oxlint.config.mts`), a few seconds |
| `npm run lint:ci` | What the pre-commit hook runs and a pull request keeps green: `npm run lint` minus the `relay/unused-fields` backlog (`oxlint.ci.mts`) |
| `npm run lint:fix` | Oxlint autofix (import order, unused imports, type imports) |
| `npm run lint:types` | The rules that need types too (`oxlint.types.mts`; they have a backlog) |
| `npm run lint:cycles` | Fails on a circular import in `src/` (`scripts/check-import-cycles.mjs`, about a second); part of `lint:ci` |
| `npm run check:loading-geometry -- <step>` | Measures skeleton vs loaded page on a running build (multi-platform-hub's script; steps in the file's header) |
| `npm run format` | Prettier check |
| `npm run format:fix` | Prettier write |
| `npm run core:link` / `core:unlink` | yalc-link/unlink the core library for local lib development |

### Pre-commit Hooks
Husky (`.husky/pre-commit`) is **staged-file-scoped**: it runs Oxlint (via `oxlint.ci.mts`) and `prettier --check` on the staged frontend files, plus `tsc --noEmit` with errors filtered to staged files only. A clean commit does not require the whole repo to pass, but today it very nearly does: `npm run lint:ci` — `npm run lint` minus the `relay/unused-fields` backlog — is green. The pull request job that runs tests and checks starts only on request, so run it yourself before you push. Keep `npm run type-check` and `npm run format` green too.

## Rules every change follows

Short forms of rules whose full text, with its reasons, is in the topic doc named after each heading.

### Data fetching (data-fetching.md, relay.md)
- `/api/graphql` → react-relay; REST → `@tanstack/react-query` with `apiClient`; legacy raw-POST GraphQL keeps
  working and moves to Relay when you rework it, never grows. Raw POST for good: `/chat/graphql` (saas-ai-agent:
  tickets, Mingo, AI settings) and `/sas/graphql` (`authErrorMessage`). No Apollo.
- Every first-party request to the tenant gateway carries `X-OpenFrame-Client` (`src/lib/client-identity.ts`):
  a new raw `fetch` spreads `clientIdentityHeaders()`; never sent to the shared auth host, presigned URLs or
  third parties.
- Every place that sends it checks **426** first (`src/lib/version-check.ts`: bail with `UpdateRequiredError`
  while `isUpdateRequired()`, `noteUpgradeRequired(response)` before any 401 → refresh → logout branch), then
  session health (`src/lib/session-health.ts`: bail with `SessionGoneError` while `isSessionGone()`,
  `noteGatewayResponse(response)` on tenant-gateway answers only).
- A query that polls the gateway: `sessionRetry` + a gated `refetchInterval` + `meta: sessionPollMeta`
  (`src/lib/session-poll.ts`); without the meta it stops on a pause and never restarts.
- Every request goes out below `SubscriptionGuard`. Anything automatic (heartbeat, registration, telemetry,
  hydrator) mounts under it and gates on `useSubscriptionOpen()`: mutations bypass the gate, so a timer-fired
  one hits a locked workspace on every interval. `useSubscriptionLock()` is for UI, never for sending.
- API feedback through `useToast` (`onError` always); error text through `src/lib/handle-api-error.ts`.

### Relay (relay.md)
- `npm run relay` after any `graphql` tag change. An operation name starts with its camelCased file name
  (`unread-counts-relay.ts` → `unreadCountsRelayQuery`).
- Enum types from `@/generated/schema-enums`, never from `src/__generated__/`. Custom scalars through
  `src/lib/graphql-scalars.ts` (`parseInstant`, `parseLocalDate`, `toInstant`, `asInstant`): never
  `new Date(x).toISOString()` into a variable, never `String(x)` out of a fragment.
- `src/graphql/` is frozen: no new file; an operation you touch there moves to its reader (query in the component
  that runs it, fragment beside its reader, mutation in the hook that owns the action).
- A row shape several operations share is an `@inline` fragment read by a plain mapper (a ladder of fragments when
  lists afford different selections), never a hand-written node type; never split one field across two steps.
- `useLazyLoadQuery` suspends: wrap only that component in the lib's `LoadingSuspense`, never a raw `<Suspense>`,
  never the whole page (`npm run check:loading`).
- A backticked word inside a GraphQL `#` comment ends the template literal.

### React (react.md)
- Hooks unconditionally at the top: no early return before a hook, no hook inside a condition or a try/catch.
- The React Compiler is on: no new `useMemo`/`useCallback`/`React.memo` for performance; a manual memo only where
  identity is semantically required. A react-hooks v7 lint error is the compiler bailing out of that component.
  `'use no memo'` only with a stated reason.
- A file importing react-hook-form at runtime, or its live-form handle types, starts with a module-level
  `'use no memo'` (`openframe/react-hook-form-needs-no-memo`, autofixable).
- A wrapper over a library hook that returns one mutated instance (TanStack's table) publishes a fresh handle per
  render, or the compiler caches the first one forever.

### Lint and format (lint.md)
- Fix what lint finds. A rule that is wrong about a file is switched off in that file, with the reason:
  `/* oxlint-disable <rule> -- <why> */` (`flamingo/disable-says-why`). The review shows a person every new one. Never name
  a file in `oxlint.config.mts`.
- `error` = a rule of the shared config, `warn` = one of this repo's structure rules; `maxWarnings: 0`, so both fail. Import order is Oxlint's
  (`perfectionist/sort-imports`), formatting is Prettier's; no `source.organizeImports`.
- The pre-commit hook runs `lint:ci` (`npm run lint` minus `relay/unused-fields`); type-aware rules are `lint:types`.

### Dependencies and the core lib (dependencies.md)
- `package.json` pins exact versions (no `^`/`~`; `.npmrc` has `save-exact=true`). A bump is checked against
  the Trivy rows of the pull request's `Flamingo Code Review / tests and checks` check.
- `@flamingo-stack/openframe-frontend-core` is an external library (`openframe-oss-lib/openframe-frontend-core/`)
  shared by every Flamingo Stack frontend: no breaking change without coordinating, never `@flamingo/ui-kit`.
  Local lib work through yalc (`npm run core:link` / `core:unlink`).

### Pages, components, pictures
- Detail pages take `?id=` (`useRequiredIdParam`), never a dynamic segment: the static export cannot serve one
  (`src/lib/ROUTES.md`, "URL conventions encoded in the registry").
- The devices, logs, policies, software-action and cloud-tenant screens render core-lib views: a UI change there
  goes lib-first (product-screens.md).
- A page component that renders its own `PageLayout` and is also embedded in a tab takes `embedded` and forwards
  `EMBEDDED_PAGE_OFFSET`; `PageLayout`/`TitleBlock` are frozen (ui-components.md).
- Server-adjacent code imports core UI through `src/lib/openframe-core-ui.tsx` (ui-components.md).
- Pictures only through lib components (`SquareAvatar`, `EntityImage`, `PersonCell`, `PeopleCell`,
  `AvatarStack`, the boxed `Image`), never `<img>` or `next/image`; a backend image URL goes through
  `getFullImageUrl(imageUrl, hash)` where the data is mapped (images-and-avatars.md).
- Forms: react-hook-form + zod. A table's URL state: the lib's `useApiParams` with a manual schema
  (forms-and-state.md).

### SaaS shell (mingo-shell.md)
- A SaaS tenant runs the Manhattan v2 shell (`components/manhattan-shell/`: chats, the chat column beside the page,
  navigation), an OSS tenant the dashboard shell; `AppShell` picks by
  `isSaasTenantMode()`, so nothing waits on a flag.
- Open a chat only through `openMingoDialog(id)` and link one with `mingoDialogLink(id)`; a new chat, a prompt or
  a draft goes through the launcher store (`mingo-launcher-store.ts`).
- One chat state per session (`MingoChatProvider`): a component that shows the chat calls `useMingoChatSurface()`,
  a reader beside it `useMingoChat()`; nothing else calls `useMingoUnifiedChatState()`.
- A new page goes into the table of `mingo/context/page-context.ts`, or it reaches Mingo as `OTHER`.

### Shells and billing (native-shells.md)
- Ask the axis that owns the feature (`isAppShell()`, `isMobileShell()`, `isDesktopShell()` from
  `src/lib/platform.ts`, the only module that identifies the shell from the injected globals, Tauri first), never "is this native?".
- `src/lib/billing-visibility.ts`: web shows and changes billing, desktop shows it read-only, mobile shows none of
  it. **Any new payment-adjacent UI must pick its tier: figures (price, plan, invoice) are gated on
  `isBillingHidden()`; anything that changes billing (upgrade/pay/cancel CTA, limit control) also on
  `isBillingReadOnly()`.**

### Over-the-air bundles (the mobile shells run releases they were not built with)

Every release's static export is also published as a signed bundle, and installed mobile apps take
the one their environment runs without a store release (`apps/mobile/docs/ota.md`). Three rules
follow for code in this app.

**1. What reaches phones only with a store build.** Apple reviewed the app as its review notes
describe it (`apps/mobile/AppStore-Review-Notes.txt`), and a bundle that makes a line of them false
changes the app after review (App Store 2.5.2, 2.3.1). These wait for a store release, however small
the diff:
- payment, price, plan or invoice visibility (`lib/billing-visibility.ts`, `lib/platform.ts`,
  `settings/billing-usage/**`, `checkout/**`, `components/subscription-lock/**`,
  `help-center/legal-documents.ts`, `help-center/legal/**`,
  `help-center/components/help-center-menu.tsx`), and any link that
  leads to a pricing or sign-up page (`components/shared/powered-by-flamingo.tsx`);
- registration and the auth UI (`(auth)/**`, how `NEXT_PUBLIC_MOBILE_AUTH_UI` is read);
- account deletion;
- permission prompts or when they appear (`native-push`, biometrics, `native-files`, camera and
  microphone flows);
- a new external service, SDK or data collection that changes the privacy label;
- a `REQUIRED_BRIDGE_LEVEL` bump.

Fixes, copy, layout, performance and new pages inside the areas the notes describe ship over the air.

**2. A bundle reports that it booted, before anything can hang.** `confirmBundleBooted()`
(`lib/native-update.ts`, called from `NativeShellInitializer` after the synchronous shell setup and
before token hydration) checks the
bridge members this bundle cannot run without and then calls `NativeUpdate.notifyReady()`. A bundle
that does not report within two launches is marked bad and the shell goes back to the one before it.
Nothing may be put in front of that call that waits on the network, a prompt or the user.

**3. Persisted state must stay readable by the bundle before it.** A rollback runs release N on
what release N+1 stored. Bump a zustand `persist` store's `version` on any shape change (with no
`migrate`, zustand discards a version it does not know, which is safe); a `migrate` returns the
defaults when the stored version is above its own; raw `localStorage` keys (`native:*`,
`auth-storage`) only gain fields. A new `window.__ENV` key needs a default: an over-the-air bundle
runs with the env of the store build it landed on.

## Architecture & Structure

### App Modes

Controlled by `NEXT_PUBLIC_APP_MODE` (see `src/lib/app-mode.ts`):

| Mode | Auth Pages | App Pages | Mingo | Description |
|------|-----------|-----------|-------|-------------|
| `oss-tenant` (default) | Yes | Yes | No | Self-hosted, full-featured |
| `saas-tenant` | No | Yes | Yes | SaaS customer tenant |
| `saas-shared` | Yes | No | No | SaaS shared auth service |

Helper functions: `isOssTenantMode()`, `isSaasTenantMode()`, `isSaasSharedMode()`, `isAuthEnabled()`, `isAppEnabled()`

### Feature Flags

Flags are **server-loaded**, not env-based. Names defined in `src/lib/feature-flags.ts` (e.g. `billings`, `cancel-subscription`, `insights`, `software-management`, `remote-access-approval`); fetched via the `feFeatureFlags(names:)` GraphQL query (`src/app/hooks/use-feature-flags-query.ts`) into `src/stores/feature-flags-store.ts`. `src/components/feature-flags-loader.tsx` runs that query but does NOT gate render: read a flag through `useFeatureFlagGate` (tri-state `loading | on | off`) wherever a wrong value would be visible or would redirect, and render the loading branch — see `src/app/hooks/use-feature-flag.ts`. The loading branch is the page's own form in a loading scope: for a flag on in every SaaS environment the one `drawsNewForm(gate)` picks, for a flag that differs between them what both forms share.

### Route Registry

All internal navigation URLs are built through the typed registry `src/lib/routes.ts` — never
hand-write an internal path string in `router.push`/`<Link href>`/`useLeavePage`/`redirect`:

```ts
import { routes } from '@/lib/routes';

router.push(routes.monitoring.root({ tab: 'policies' }));   // /monitoring?tab=policies
router.push(routes.customers.details(id, { tab: 'tickets' }));
<Link href={routes.devices.details(deviceId)} />
```

**When adding a new page, tab, or component that links anywhere, update `routes.ts` first,
following its typing:**
- New page/route → add an entry to `routes` (static string, or a builder function when it takes
  an id / query params), then use `routes.*` at every call site.
- New `?tab=` view → add the tab id to `TAB_IDS` and reference the derived union / `TAB_IDS`
  from the page's `TabItem[]` definition instead of re-typing string literals.
- New query param on an existing route → extend that builder's typed options object.
- Builders take `string | number` ids on purpose — guard nullable ids at the call site instead
  of widening the type.

Full rules, rationale, and the list of intentional exceptions (`not-found.tsx` legacy-redirect
table, `pathname.startsWith()` active-state checks, external/API URLs):

`src/lib/ROUTES.md` — not loaded with this file: read it before adding or renaming a route, a `?tab=`, a query param or an overlay param.

## Accessibility Standards

### Required Practices
1. **Semantic HTML** — Use proper HTML elements and core library components
2. **Keyboard Navigation** — Core library provides automatic support
3. **Screen Reader Support** — Add aria-labels and descriptions
4. **Color/Contrast** — Use ODS design tokens only
5. **Focus Management** — Handle focus in modals and dynamic content

### ODS Design Tokens

All styling uses ODS design tokens: never hardcode colors, font families, font sizes, or spacing.

The full canonical ODS token rules (colors, spacing, typography, z-index, Figma workflow) are the **single
source of truth** maintained in `@flamingo-stack/openframe-frontend-core`, installed at
`node_modules/@flamingo-stack/openframe-frontend-core/src/ODS_TOKEN_RULES.md`. They are not loaded with this
file: read them before writing or changing classes or styles. Edit the rules in the core lib, not here. In short:

- Colors: `ods-*` classes only (`bg-ods-card`, `text-ods-text-secondary`, `border-ods-border`,
  `text-ods-error`…); never hex, `rgb()`, a Tailwind palette class or `var(--ods-attention-*)` (lint rejects the first three).
- Spacing: `gap-[var(--spacing-system-xl)]`-style utilities over the `--spacing-system-*` scale; an `f` variant
  (`xsf`, `sf`, `mf`, `lf`, `xlf`) stays fixed across breakpoints, the plain one grows on desktop.
- Type: `text-h1`…`text-h6`, `text-code`, `text-badge`; never `text-[16px]`, `text-4xl` or a font-family override.

**Tailwind preset:** ODS colors/utilities are provided via the core library's Tailwind preset (see `tailwind.config.ts`).

**The stylesheet is inside each page's HTML, and small** (the lib's `style-sources` and `next-styles`, shared with
the hub). Tailwind's `content` is what the routes import (`appStyleSources`), never a directory or the lib's
`dist`. `<RouteStyles complete />` in the root layout writes the whole sheet into every page, so a page paints
without a second request for it (production builds and the static export; `next dev` keeps links). So
`npm run css:budget:check` fails over its brotli budget: over budget means a route imports something it does not
render; raise the budget in `package.json` only with the reason. No CI job runs it: run it yourself (after
`npm run generate-enums && npm run relay`) when you add a page, import a new lib component or bump the lib.
Never `import()` a lib barrel: everything it exports then stays in the sheet and in the lazy chunk. Import a local
module that re-exports the one component (`components/shared/lazy-markdown.tsx`).

### Content Area Breakpoints (page content follows its own width)

The SaaS shell makes `<main>` a content area, and the chat column beside the page narrows it: page content
lays out by the width of `<main>`, not the window. The full rule is "Content area breakpoints" in the ODS rules
above; what it means here:

- **Page content uses `content-md:` / `content-lg:`** (720 / 1024px of content; also `content-sm/xl/2xl`,
  `content-max-md/lg`), never `md:` / `lg:`. Outside the content area (an OSS tenant, overlays portalled to
  `<body>`) they fall back to the viewport's 800 / 1280px, so they are always safe in page content.
- **Window chrome keeps `md:` / `lg:`**: header, navigation, modals, sheets, drawers, dropdowns,
  toasts, fixed bars. Never mix `md:` and `content-md:` in one class string (`flamingo/no-mixed-layout-variants`);
  stacked, `md:content-max-md:`, is allowed.
- **JS layout decisions use `useContentMdUp()` / `useContentLgUp()` / `useContentBreakpoint()`**, not
  `useMdUp()` / `useLgUp()`.
- **Do not measure the window** (`vw`, `w-screen`, a `resize` listener on `window`) for page layout:
  it does not see the panel. Measure the element (`ResizeObserver`, see `remote-shell/page.tsx`).
- **Tokens need nothing:** under 720px of content the mobile `text-h*` / `--spacing-system-*` values
  apply by themselves (`ods-content-area-tokens.css` in the core lib).
- A "cleanup" of `content-md:` back to `md:` is a regression, not a simplification: it only shows with
  the chat beside the page.

---

**Final Reminders:**
1. **Core library is EXTERNAL** — separate repo, not part of OpenFrame
2. **Always use core library components** — no custom UI primitives
3. **Always use `useToast`** for all API operation feedback
4. **Use ODS design tokens** — never hardcode colors or styles
5. **Use react-relay for GraphQL** (gradual migration — prefer it wherever possible); **TanStack React Query for REST** — no Apollo Client, no new raw-POST GraphQL
6. **Use react-hook-form + zod** for forms
7. **Oxlint + Prettier, rules from the core library's shared config**: an exception
   stands in its file and says why; keep the files you touch clean
8. **Normalize multi-source device data** — Fleet-first priority; merge logic in `use-device-details.ts` `createDevice()`
9. **Build internal URLs via `routes.*` from `src/lib/routes.ts`** — no raw path strings; new pages/tabs must be added to the registry (see `src/lib/ROUTES.md`)

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
