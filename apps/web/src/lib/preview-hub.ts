/**
 * PREVIEW of PR 1081 (CU-17tkuw6dcd9): delete before this PR merges.
 *
 * The test environment's gateway is shared and reads the live hub, which does not have the playbooks yet. On that
 * environment only, the two public lists the chat reads while a person types (the commands with their records, and the
 * quick actions) come from the playbooks preview of the hub. They are public, so nothing of the session is sent.
 */
const TEST_ENVIRONMENT = 'tenant-5042-83.dev.openframe.build';
const PREVIEW_HUB = 'https://openframe-git-feat-chat-playbooks-flamingocx.vercel.app';
const PUBLIC_LISTS = /^\/content(\/api\/docs\/(?:commands(?:\/records)?|empty-state))\/?$/;

export function readPlaybooksFromPreviewHub(): void {
  if (typeof window === 'undefined' || window.location.hostname !== TEST_ENVIRONMENT) return;
  const original = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const address = input instanceof Request ? input.url : String(input);
    const url = new URL(address, window.location.origin);
    const list = url.origin === window.location.origin ? PUBLIC_LISTS.exec(url.pathname)?.[1] : undefined;
    if (!list) return original(input, init);
    return original(`${PREVIEW_HUB}${list}${url.search}`, { signal: init?.signal, credentials: 'omit' });
  };
}
