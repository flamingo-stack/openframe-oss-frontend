import { useRouter } from 'next/navigation';
import { useMemo } from 'react';

/**
 * Longest address (path and query) written through Next's router, which asks the server for the page of every address
 * it writes. A tenant gateway with Netty's default limit refuses a request line over 4,096 bytes (414), and Next
 * answers any refusal by loading the address as a page, so the browser's own error page replaced the app. Kept at that
 * default although a gateway may take more: not every environment does. The rest is room for the method, the protocol
 * and Next's `_rsc` param.
 */
const MAX_ROUTED_ADDRESS_LENGTH = 4000;

/** Whether the address is this same page with a query the router cannot ask the server for. */
function isLongQueryOfThisPage(href: string): boolean {
  const target = new URL(href, window.location.href);
  return (
    target.origin === window.location.origin &&
    target.pathname === window.location.pathname &&
    target.pathname.length + target.search.length > MAX_ROUTED_ADDRESS_LENGTH
  );
}

/**
 * Next's router for code that writes the page's own query (filters, a cursor, a tab beside them): a long one is written
 * by the browser's history, which Next syncs into `useSearchParams` without a request. The core library gets this
 * router too (`register-embed-shims.ts`), so `useApiParams` needs nothing at its call sites.
 */
export function useAddressRouter(): ReturnType<typeof useRouter> {
  const router = useRouter();
  // The library's `useApiParams` keeps its setters by the router's identity.
  return useMemo(
    () => ({
      ...router,
      push: (...args) => {
        if (isLongQueryOfThisPage(args[0])) window.history.pushState(null, '', args[0]);
        else router.push(...args);
      },
      replace: (...args) => {
        if (isLongQueryOfThisPage(args[0])) window.history.replaceState(null, '', args[0]);
        else router.replace(...args);
      },
    }),
    [router],
  );
}
