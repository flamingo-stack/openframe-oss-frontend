/**
 * PREVIEW of PR 1081 (CU-17tkuw6dcd9): delete before this PR merges.
 *
 * The test environment's GraphQL router is shared and composes its schema from main, so it refuses what this change adds:
 * a message that names a playbook, and a ticket's chat read with the playbook it started (the whole chat came up empty).
 * On that environment only, both go to the assistant's own endpoint on the same gateway, the one the router calls.
 */
/**
 * Any pull request environment: the preview runs this build from the bot's draft (its own pull request number), and only
 * a preview that pins this build runs this code. The number after the pull request changes with every rebuild.
 */
const TEST_ENVIRONMENT = /^tenant-\d+-\d+\.dev\.openframe\.build$/;
const SHARED_ROUTER = '/api/router/graphql';
const ASSISTANT = '/chat/graphql';

const namesPlaybook = (init: RequestInit | undefined) =>
  typeof init?.body === 'string' && (init.body.includes('"playbook":{') || init.body.includes('playbookCommand'));

export function sendPlaybooksPastTheSharedRouter(): void {
  if (typeof window === 'undefined' || !TEST_ENVIRONMENT.test(window.location.hostname)) return;
  const original = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.origin);
    const isRouted = url.origin === window.location.origin && url.pathname === SHARED_ROUTER;
    return original(isRouted && namesPlaybook(init) ? ASSISTANT : input, init);
  };
}
