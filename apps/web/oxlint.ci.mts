import { defineLint } from '@flamingo-stack/openframe-frontend-core/oxlint-config';
import { defineConfig } from 'oxlint';

import { blocks, jsPlugins, root, settings } from './oxlint.config.mts';

/*
 * What the pre-commit hook runs and a pull request keeps green: `npm run lint` minus the one rule still carrying a
 * backlog.
 *
 * `relay/unused-fields` cannot be cleared by a mechanical pass — each finding is a decision about whether a query should
 * stop selecting a field or a consumer should start reading it through a fragment. It stays ON in `oxlint.config.mts`,
 * which is what the editor loads: a field you over-fetch in a file you are touching is still reported where you can act
 * on it. Only this config is blind to it, so the count can drain without a PR being blocked on somebody else's.
 *
 * Delete this file once the backlog reaches zero; `npm run lint` is then the command to run.
 */
export default defineConfig(
  defineLint({
    root,
    blocks: [
      ...blocks,
      {
        name: 'openframe-frontend/ci-relay-unused-fields-backlog',
        files: ['**/*.{js,jsx,ts,tsx}'],
        rules: { 'relay/unused-fields': 'off' },
      },
    ],
    settings,
    jsPlugins,
    maxWarnings: 0,
  }),
);
