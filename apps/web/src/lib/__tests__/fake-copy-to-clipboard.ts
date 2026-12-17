import type { useCopyToClipboard } from '@flamingo-stack/openframe-frontend-core/hooks';

type CopyHook = typeof useCopyToClipboard;
type Toast = (toast: { title?: string; description?: string; variant?: string }) => unknown;

/**
 * A test double of the lib's `useCopyToClipboard` whose toasts reach the test's own `toast` spy: the lib's hook raises
 * its toast inside the lib, where a mock of the `hooks` barrel does not reach. It writes through `navigator.clipboard`
 * (which the test stubs) and says what the lib's hook says: the copy's own words over the hook's, the lib's defaults
 * under both. Load it inside a `vi.mock` factory (`await import(...)`), since the factory is hoisted above imports.
 */
export function fakeCopyToClipboard(toast: Toast): CopyHook {
  return (options = {}) => ({
    copied: false,
    copy: async (value, words = {}) => {
      const said = {
        successTitle: 'Copied',
        successDescription: 'Copied to clipboard',
        errorTitle: 'Copy failed',
        errorDescription: 'Could not copy to clipboard',
        ...options,
        ...words,
      };
      try {
        await navigator.clipboard.writeText(await value);
      } catch {
        toast({ title: said.errorTitle, description: said.errorDescription, variant: 'destructive' });
        return false;
      }
      toast({ title: said.successTitle, description: said.successDescription, variant: 'success' });
      return true;
    },
  });
}
