import { fileURLToPath } from 'node:url';

import { defineLint } from '@flamingo-stack/openframe-frontend-core/oxlint-config';
import next from '@flamingo-stack/openframe-frontend-core/oxlint-config/next';
import relay from '@flamingo-stack/openframe-frontend-core/oxlint-config/relay';
import tests, { testSettings } from '@flamingo-stack/openframe-frontend-core/oxlint-config/tests';
import { defineConfig } from 'oxlint';

import { A11Y_RECOMMENDED, NO_SPINNERS, RESTRICTED_SYNTAX } from './lint-rules/conventions.mjs';

/** Source the size and mechanical-convention blocks below cover: app code, not tests. Generated output is git-ignored, so lint never reads it. */
const APP_SOURCE = ['src/**/*.{ts,tsx}'];
const NOT_APP_SOURCE = ['**/*.test.{ts,tsx}', '**/__tests__/**'];

/*
 * What the editor loads (see .vscode/settings.json) and `npm run lint` runs. The rules that need types are in
 * oxlint.types.mts, which extends this file, because they still carry a backlog.
 *
 * Every rule comes from the shared config in
 * `@flamingo-stack/openframe-frontend-core/oxlint-config` — the same one the
 * library and the other Flamingo frontends load. Nothing is restated here;
 * only what is genuinely local to this repo belongs below, and each block says
 * why it exists.
 *
 * Order is load-bearing: a later block wins over an earlier one.
 *
 * A block is for a kind of file, never for one: a rule that is wrong about one file is switched off in that file, by a
 * comment that says why (`oxlint-disable <rule> -- <why>`). Lint refuses one without a reason and one nothing needs.
 */
export const blocks = [
  ...next,
  ...relay,
  ...tests,

  {
    // `src/lib/*.test.mjs` runs under `node --test`, not Vitest (the `test:node`
    // script). `no-import-node-test` assumes every test file is a Vitest one and
    // its FIXER rewrites `import { test } from 'node:test'` to a vitest import —
    // which would break these three files on the next `oxlint --fix`. The other
    // two Vitest rules simply have nothing to say about a node:test file.
    name: 'openframe-frontend/node-test-runner',
    files: ['**/*.test.mjs'],
    rules: {
      'vitest/no-import-node-test': 'off',
      'vitest/expect-expect': 'off',
      'vitest/valid-expect': 'off',
    },
  },

  {
    // `must-colocate-fragment-spreads` wants the module that SPREADS a fragment to be the module that renders its
    // consumer. `src/graphql/**` holds operations and `@inline` fragment definitions and renders nothing at all: a row
    // shape is declared once, spread by every operation that needs it, and read by a mapper (`readInlineData`).
    // Everywhere else the rule stays on: a fragment spread far from the component that reads it is how Relay code rots.
    name: 'openframe-frontend/fragment-definitions-render-nothing',
    files: ['src/graphql/**/*.ts'],
    rules: { 'relay/must-colocate-fragment-spreads': 'off' },
  },

  {
    // A picture is drawn by the core lib (`SquareAvatar`, `EntityImage`, the
    // boxed `Image`), never by `next/image` directly: the lib's picture resolves a
    // backend image path to the gateway and, in the native shells, fetches it with
    // the bearer (`useAuthedAsset`). `next/image` on its own 401s there, the way
    // the raw `<img>` that `@next/next/no-img-element` already refuses does.
    // `register-embed-shims.ts` is where the app hands `next/image` to the lib.
    //
    // The same rule also refuses the lib's spinners (`NO_SPINNERS`). One block, because a second block setting
    // `no-restricted-imports` on the same files would replace these options, not add to them. `openframe-core-ui.tsx`
    // is the client-boundary re-export of the whole UI barrel (`export *`), not a caller.
    name: 'openframe-frontend/restricted-imports',
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'next/image',
              message:
                'Draw pictures with the core lib (SquareAvatar, EntityImage, or the boxed Image from ' +
                '@flamingo-stack/openframe-frontend-core/embed-shims): next/image alone cannot load a gateway ' +
                'picture in the native shells. See "Images and Avatars" in apps/web/CLAUDE.md.',
            },
            ...NO_SPINNERS,
          ],
        },
      ],
    },
  },

  {
    // `relay/generated-typescript-types` matches on the HOOK NAME alone. This app
    // runs react-relay and TanStack React Query side by side on purpose (see
    // CLAUDE.md: Relay for `/api/graphql`, react-query for REST and the
    // `/chat/graphql` service), and both export `useQuery` and `useMutation` — so
    // the rule demanded a Relay artifact type on 51 react-query call sites that
    // have no Relay operation to name, against 9 real Relay ones.
    //
    // The 9 were fixed rather than exempted (relay-items, run-script-select-step,
    // use-tag-mutations all carry their generated types now). What is off here is
    // a check that cannot tell the two libraries apart; the loss is small, because
    // a Relay hook without its type argument does not silently do the wrong thing
    // — it hands back untyped data that the consuming code fails to compile
    // against. Revisit if the plugin ever learns to resolve the import.
    name: 'openframe-frontend/relay-hook-names-collide-with-react-query',
    files: ['**/*.{js,jsx,ts,tsx}'],
    rules: { 'relay/generated-typescript-types': 'off' },
  },

  {
    // `scripts/server-entry.js` is the Docker entrypoint: plain CommonJS run by
    // `node`, never bundled, never type-checked.
    //
    // `no-param-reassign` goes with it (the next block), and only for this file: the
    // workaround IS a monkey-patch. It replaces the handler inside `http.createServer`'s own
    // `args`, then swaps `res.writeHead` / `res.write` / `res.end` and fixes
    // `res.statusCode` on the response Node handed it — writing to those objects
    // is the entire mechanism, and there is no version of it that leaves its
    // arguments alone. Scoped to the one file so an ordinary helper under
    // `scripts/` still cannot mutate what it was passed.
    name: 'openframe-frontend/commonjs-scripts',
    files: ['scripts/**/*.js'],
    rules: { 'typescript/no-require-imports': 'off' },
  },

  {
    // react-hook-form mutates `control` and proxies `formState`, which the React
    // Compiler's memoization cannot observe (stale `watch()`, dead `reset()`), and its
    // own diagnostics cannot catch it. Local rather than shared: it encodes this repo's
    // dependency set, not a React rule. Drop it, and the directives, on react-hook-form
    // 7.75 + React 19.2.5 — see the rule's header.
    name: 'openframe-frontend/react-hook-form-react-compiler',
    files: ['**/*.{ts,tsx}'],
    rules: { 'openframe/react-hook-form-needs-no-memo': 'error' },
  },

  {
    // One field-label scale across the dashboard: the lib's `large` (text-h4), as the script forms have it. The lib
    // keeps text-h6 as its default for the other Flamingo apps, so every call site here opts in, and this rule (which
    // fixes it) keeps a new form from starting on the small default. The auth pages are their own layout and keep the
    // lib default.
    name: 'openframe-frontend/form-label-scale',
    files: ['src/**/*.tsx'],
    ignores: ['src/app/(auth)/**'],
    rules: { 'openframe/form-label-scale': 'error' },
  },

  {
    // The lint configs are `oxlint.*.mts`, which the shared devDependencies
    // allowlist does not name, so every import they make (`oxlint`) reads as a production dependency. They are lint
    // tooling; nothing they import ships.
    name: 'openframe-frontend/lint-configs',
    files: ['oxlint.*.mts'],
    rules: { 'import-js/no-extraneous-dependencies': ['error', { devDependencies: true }] },
  },

  {
    // A file holds at most 300 lines of code and a function (a component, a hook) at most 150, blank lines and
    // comments not counted. Past that a unit is split by responsibility (hub rules SIZE-001 and SRP-001): the units
    // nobody can hold in their head are where duplication, mode flags and effect chains grew. `warn`, because no fix
    // is mechanical; CI runs with `--max-warnings 0`.
    name: 'openframe-frontend/unit-size',
    files: APP_SOURCE,
    ignores: NOT_APP_SOURCE,
    rules: {
      'max-lines': ['warn', { max: 300, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['warn', { max: 150, skipBlankLines: true, skipComments: true }],
    },
  },

  {
    // The shell globals are read in `platform.ts` (which shell is this) and `native-shell.ts` (typed bridge access)
    // only; everything else asks the narrowest axis, `isAppShell()` / `isMobileShell()` / `isDesktopShell()` (hub rule
    // OPENFRAM-006-2). Tauri is probed before Capacitor there, because the desktop shell injects a Capacitor-shaped
    // bridge: a direct `window.Capacitor` check reports every desktop install as mobile.
    name: 'openframe-frontend/shell-globals-through-platform',
    files: APP_SOURCE,
    ignores: NOT_APP_SOURCE,
    rules: {
      'no-restricted-properties': [
        'warn',
        ...['Capacitor', '__TAURI__', '__TAURI_INTERNALS__', '__OPENFRAME_SHELL__'].map(property => ({
          object: 'window',
          property,
          message: 'Ask src/lib/platform.ts (isAppShell / isMobileShell / isDesktopShell) or use native-shell.ts.',
        })),
      ],
    },
  },

  {
    // The mechanical conventions that share `no-restricted-syntax` (`lint-rules/conventions.mjs`): `NEXT_PUBLIC_*`
    // through runtimeEnv, ODS colour tokens in class strings, internal URLs from `routes`, no new raw-POST to
    // /api/graphql. One rule, so a line that breaks one for a reason is excused by itself.
    name: 'openframe-frontend/restricted-syntax',
    files: APP_SOURCE,
    ignores: NOT_APP_SOURCE,
    rules: { 'eslint-js/no-restricted-syntax': ['warn', ...RESTRICTED_SYNTAX] },
  },

  {
    // No new module in src/graphql/: operations live with their readers, and the folder only shrinks (CLAUDE.md,
    // GraphQL with react-relay). Not autofixable, so a warning, which `--max-warnings 0` still blocks.
    name: 'openframe-frontend/no-graphql-folder',
    files: ['src/graphql/**/*.{ts,tsx}'],
    ignores: NOT_APP_SOURCE,
    rules: { 'openframe/no-graphql-folder': 'warn' },
  },

  {
    // A `store-and-network` read composes its boundary's key, or a visit cut short leaves its answer to the next one
    // (react-relay 20.1.1; see the rule's header). Not autofixable (the boundary is the other half), so a warning.
    name: 'openframe-frontend/relay-visit-key',
    files: ['src/**/*.{ts,tsx}'],
    ignores: NOT_APP_SOURCE,
    rules: { 'openframe/relay-visit-key': 'warn' },
  },

  {
    // A component takes at most 10 props and a component or hook runs at most 3 effects of its own (hub rules SIZE-001
    // and SRP-001): past that it is several components or several concerns. See the rule's header for what counts.
    name: 'openframe-frontend/component-shape',
    files: ['src/**/*.tsx', 'src/**/use-*.ts'],
    ignores: NOT_APP_SOURCE,
    rules: { 'openframe/component-shape': ['warn', { maxProps: 10, maxEffects: 3 }] },
  },

  {
    // eslint-plugin-jsx-a11y's recommended set on top of the six rules the Next preset turns on (hub rule A11Y-001:
    // WCAG 2.1 AA is a requirement here). The reviewer judges what lint cannot see: focus that lands and returns,
    // announced state, contrast.
    name: 'openframe-frontend/a11y',
    files: ['src/**/*.tsx'],
    ignores: NOT_APP_SOURCE,
    rules: A11Y_RECOMMENDED,
  },
];

export const settings = {
  ...testSettings,
  // The `testing-library` rules default to "aggressive module reporting": with
  // no utils module declared they treat ANY `render`/`act` call as Testing
  // Library's, even in a file that never imports it. `script-editor-view.test`
  // is exactly that — a hand-rolled `createRoot()` harness using React's own
  // `act` — and `no-unnecessary-act` fired on its `root.render(...)`.
  // Declaring the module as 'off' narrows the plugin to real imports from
  // `@testing-library/*`; every rule stays on for the files that do use it.
  'testing-library/utils-module': 'off',
};

/** This app's own rules, `openframe/<rule>`. */
export const jsPlugins = { openframe: fileURLToPath(new URL('./lint-rules/index.mjs', import.meta.url)) };

export default defineConfig(defineLint({ blocks, settings, jsPlugins, maxWarnings: 0 }));
