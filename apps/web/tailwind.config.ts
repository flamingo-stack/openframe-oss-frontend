import { appStyleSources, withRouteStylesTailwind } from '@flamingo-stack/openframe-frontend-core/style-sources';
import openframeCorePreset from '@flamingo-stack/openframe-frontend-core/tailwind.config.ts';
import type { Config } from 'tailwindcss';

const config: Config = {
  // The files the app's routes import, its own and the design-system lib's (`style-sources`):
  // Tailwind writes a rule only for a class something on a page can render. A getter: every CSS worker of a
  // build loads this file, and only the one step that uses the list walks the imports.
  get content() {
    return appStyleSources({ root: __dirname, appDir: 'src/app' });
  },
  // Prettier's Tailwind plugin loads this config too and puts a list of its own here.
  set content(files) {
    Object.defineProperty(this, 'content', { value: files, writable: true, enumerable: true });
  },
  // The whole theme is the lib's preset: ODS colours and tokens, and its plugins (tailwindcss-animate
  // included). Give the app no `safelist` of its own: it would replace the preset's.
  presets: [openframeCorePreset],
};

// Under `next-styles build` the root sheet carries no utilities: each page brings its own.
export default withRouteStylesTailwind(config);
