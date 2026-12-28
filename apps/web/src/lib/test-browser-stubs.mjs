/**
 * Module stubs for the `node --test` suites that load the whole native-login graph
 * (native-login -> auth-api-client -> token-store -> force-logout): two packages there assume a
 * browser at import time. next-runtime-env is CJS-only here and reads `globalThis.testEnv`
 * instead; the core-lib hooks barrel touches `document` at module scope. Everything under
 * src/lib runs for real. Import this for its side effect BEFORE the dynamic `await import()` of
 * the module under test; it brings `test-module-resolve.mjs` with it.
 */

import { registerHooks } from 'node:module';
import './test-module-resolve.mjs';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next-runtime-env') return { url: 'stub:next-runtime-env', shortCircuit: true };
    if (specifier === '@flamingo-stack/openframe-frontend-core/hooks') {
      return { url: 'stub:core-hooks', shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === 'stub:next-runtime-env') {
      return { format: 'module', shortCircuit: true, source: 'export const env = k => globalThis.testEnv[k];' };
    }
    if (url === 'stub:core-hooks') {
      return { format: 'module', shortCircuit: true, source: 'export const clearAuthedImageCache = () => {};' };
    }
    return nextLoad(url, context);
  },
});
