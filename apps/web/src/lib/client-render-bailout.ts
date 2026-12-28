/**
 * "Render this subtree on the client instead": Next's own signal, not an error. Thrown by both halves of the data layer
 * (`relay/environment.ts`, `api-client.ts`) when a suspending query asks for data during a server render.
 *
 * A plain `Error` here works but is REPORTED: React recovers by client-rendering
 * the boundary, then Next surfaces it as a `Recoverable Error` in the dev overlay
 * on every single load, and logs it server-side per request. Neither is a real
 * failure — a server render with no session was never going to produce data.
 *
 * `digest === 'BAILOUT_TO_CLIENT_SIDE_RENDERING'` is the contract Next checks to
 * treat a throw as an intentional bail-out; it is exactly how `next/dynamic` with
 * `ssr: false` opts a component out of SSR. Both ends honor it:
 *   - `next/dist/client/react-client-callbacks/on-recoverable-error.js`
 *     — `if (isBailoutToCSRError(cause)) return;` → no overlay, no client report
 *   - `next/dist/server/app-render/create-error-handler.js`
 *     — returns the digest before logging, and `isRelevantError` excludes it
 *
 * The digest string is replicated rather than deep-imported from
 * `next/dist/shared/lib/lazy-dynamic/bailout-to-csr`, whose path is internal.
 * If a future Next were to change the string, this degrades LOUDLY — back to a
 * visible recoverable error — rather than silently swallowing a real failure.
 */
export class BailoutToClientRenderError extends Error {
  readonly digest = 'BAILOUT_TO_CLIENT_SIDE_RENDERING';

  constructor() {
    super('Bail out to client-side rendering: a query has no session during a server render');
  }
}
