/**
 * PREVIEW of PR 1081 (CU-17tkuw6dcd9): delete before this PR merges.
 *
 * The test environment's gateway is shared and reads the live hub, which does not have the playbooks yet. On that
 * environment only, the public lists the chat reads (the commands with their records, the chips of the page, and the
 * agents' chips) come from the playbooks preview of the hub. They are public, so nothing of the session is sent.
 *
 * Its GraphQL router is shared too and composes its schema from main, so it refuses a message that names a playbook.
 * That message goes to the assistant's own endpoint on the same gateway, the one the router calls.
 */
/**
 * Any pull request environment: the preview runs this build from the bot's draft (its own pull request number), and only
 * a preview that pins this build runs this code. The number after the pull request changes with every rebuild.
 */
const TEST_ENVIRONMENT = /^tenant-\d+-\d+\.dev\.openframe\.build$/;
const PREVIEW_HUB = 'https://openframe-git-feat-chat-playbooks-flamingocx.vercel.app';
const PUBLIC_LISTS =
  /^\/content(\/api\/(?:docs\/(?:commands(?:\/records)?|empty-state)|ai-agents(?:\/[a-z0-9-]+)?))\/?$/;
const SHARED_ROUTER = '/api/router/graphql';
const ASSISTANT = '/chat/graphql';

const namesPlaybook = (init: RequestInit | undefined) =>
  typeof init?.body === 'string' && init.body.includes('"playbook":{');

export function readPlaybooksFromPreviewHub(): void {
  if (typeof window === 'undefined' || !TEST_ENVIRONMENT.test(window.location.hostname)) return;
  const original = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const address = input instanceof Request ? input.url : String(input);
    const url = new URL(address, window.location.origin);
    if (url.origin !== window.location.origin) return original(input, init);
    if (url.pathname === SHARED_ROUTER && namesPlaybook(init)) return original(ASSISTANT, init);
    const list = PUBLIC_LISTS.exec(url.pathname)?.[1];
    if (!list) return original(input, init);
    return original(`${PREVIEW_HUB}${list}${url.search}`, { signal: init?.signal, credentials: 'omit' });
  };
}
