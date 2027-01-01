import { defineLint } from '@flamingo-stack/openframe-frontend-core/oxlint-config';
import typeChecked from '@flamingo-stack/openframe-frontend-core/oxlint-config/type-checked';
import { defineConfig } from 'oxlint';

import { blocks, jsPlugins, settings } from './oxlint.config.mts';

/** Outside the TypeScript project (tsconfig.json includes `src/**` plus the Next type shims only). */
const OUTSIDE_THE_TYPESCRIPT_PROJECT = ['*.config.{ts,mts}', 'oxlint.*.mts', 'scripts/**', 'vitest.setup.ts'];

/*
 * The rules that need types: floating promises, the unsafe-`any` family, misused await. Its own command
 * (`npm run lint:types`) because they carry a backlog, not because they are slow. Extends the config instead of
 * restating it; once the backlog is at zero these blocks belong there.
 */
export default defineConfig(
  defineLint({
    blocks: [...blocks, ...typeChecked.map(block => ({ ...block, ignores: OUTSIDE_THE_TYPESCRIPT_PROJECT }))],
    settings,
    jsPlugins,
    typeAware: true,
    maxWarnings: 0,
  }),
);
