import { defineLint } from '@flamingo-stack/openframe-frontend-core/oxlint-config';
import { typeCheckedIn } from '@flamingo-stack/openframe-frontend-core/oxlint-config/type-checked';
import { defineConfig } from 'oxlint';

import { blocks, jsPlugins, root, settings } from './oxlint.config.mts';

/*
 * The rules that need types: floating promises, the unsafe-`any` family, misused await. Its own command
 * (`npm run lint:types`) because they carry a backlog, not because they are slow. Extends the config instead of
 * restating it; once the backlog is at zero these blocks belong there.
 */
export default defineConfig(
  defineLint({
    root,
    blocks: [...blocks, ...typeCheckedIn(new URL('./tsconfig.json', import.meta.url))],
    settings,
    jsPlugins,
    typeAware: true,
    maxWarnings: 0,
  }),
);
